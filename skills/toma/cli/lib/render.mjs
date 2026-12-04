// toma render: frame por frame, con motion blur de obturador real (promedio en luz lineal), repartido en procesos.
//
// Perfiles (cualquiera se ajusta con --escala, --fps, --obturador, --muestras):
//   borrador (por defecto)  360p, sin blur: para revisar ritmo y cortes rápido
//   --final                 1080p a los fps del proyecto, obturador 180° con 4 submuestras: el que se publica
//   --4k                    4K60 con 8 submuestras: solo si una red lo aprovecha
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, args, fallar } from './util.mjs';
import { abrir, cerrar } from './navegador.mjs';
import { trabajadores, tramos, hijo } from './paralelo.mjs';

// sRGB ↔ lineal con tablas: la mezcla de submuestras se hace en luz lineal, como en una cámara.
const A_LINEAL = new Float32Array(256).map((_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const PASOS = 4096;
const A_SRGB = new Uint8Array(PASOS + 1).map((_, i) => {
  const v = i / PASOS;
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, s)) * 255);
});

const PERFILES = {
  borrador: { escala: 1 / 3, obturador: 0, muestras: 1, preset: 'veryfast', crf: 23 },
  final: { escala: 1, obturador: 180, muestras: 4, preset: 'slow', crf: 16 },
  '4k': { escala: 2, fps: 60, obturador: 180, muestras: 8, preset: 'slow', crf: 14 },
};

export async function comando(argv) {
  const a = args(argv, { final: 'bool', '4k': 'bool', fps: 'val', obturador: 'val', muestras: 'val', salida: 'val',
                         audio: 'val', desde: 'val', hasta: 'val', escala: 'val', trabajadores: 'val',
                         segmento: 'bool', 'sin-audio': 'bool' });
  const { raiz, cfg } = leerProyecto();
  const ffmpeg = requerirDelProyecto(raiz, 'ffmpeg-static');

  const nombrePerfil = a['4k'] ? '4k' : a.final ? 'final' : 'borrador';
  const perfil = PERFILES[nombrePerfil];
  const fps = Number(a.fps || perfil.fps || cfg.fps);
  const escala = a.escala ? Number(a.escala) : perfil.escala;
  const obturador = Number(a.obturador ?? perfil.obturador);     // grados; 0 = sin blur
  const muestras = obturador > 0 ? Number(a.muestras || perfil.muestras || 4) : 1;
  const desde = Number(a.desde || 0), hasta = Number(a.hasta || cfg.duracion);
  const salida = path.resolve(a.salida || path.join(raiz, 'render', `${cfg.nombre}-${nombrePerfil === '4k' ? 'final-4k' : nombrePerfil}.mp4`));
  fs.mkdirSync(path.dirname(salida), { recursive: true });

  const par = (x) => 2 * Math.round(x / 2);              // yuv420p pide lados pares
  const W = par(cfg.ancho * escala), H = par(cfg.alto * escala);
  const geo = { W, H, fps, escala, obturador, muestras, preset: perfil.preset, crf: perfil.crf };

  // Un tramo para un proceso padre: se reparte y se junta.
  const n = a.segmento ? 1 : trabajadores(a.trabajadores, { porTrabajadorGB: escala > 1.5 ? 1.6 : escala > 0.5 ? 0.8 : 0.5 });
  const partes = tramos(desde, hasta, fps, n);
  const t0 = Date.now();
  let quietos = 0;
  if (partes.length === 1) {
    const sinAudio = a.segmento || a['sin-audio'];
    const audio = sinAudio ? null : elegirAudio(raiz, cfg, a, desde);
    quietos = await renderTramo(raiz, cfg, ffmpeg, geo, desde, hasta, salida, audio, a.segmento);
  } else {
    quietos = await renderRepartido(raiz, cfg, ffmpeg, geo, partes, salida, a.segmento || a['sin-audio'] ? null : elegirAudio(raiz, cfg, a, desde));
  }
  if (a.segmento) { console.log(`@quietos ${quietos}`); return 0; }

  const seg = (Date.now() - t0) / 1000;
  const total = Math.round((hasta - desde) * fps);
  console.log(`\n${nombrePerfil === 'borrador' ? 'Borrador' : 'Final'} ${W}×${H} @ ${fps} fps · ` +
    (obturador > 0 ? `obturador ${obturador}° (${muestras} submuestras; ${quietos} cuadros quietos sin blur)` : 'sin blur') +
    ` · ${partes.length} proceso(s) · ${seg.toFixed(0)} s (${(total / seg).toFixed(1)} cuadros/s) → ${salida}`);
  if (nombrePerfil === 'borrador') console.log('Cuando el corte esté aprobado: `toma render --final` (1080p con blur).');
  return 0;
}

// Prioridad: --audio, la mezcla de `toma sonido`, y si no, la música cruda de toma.json.
function elegirAudio(raiz, cfg, a, desde) {
  const audio = a.audio || cfg.mezcla || cfg.audio;
  if (!audio) return null;
  if (!fs.existsSync(path.resolve(raiz, audio))) fallar(`no encuentro el audio ${audio}`);
  const inicio = desde + (!a.audio && !cfg.mezcla && cfg.audio ? cfg.audio_desde || 0 : 0);
  return { ruta: path.resolve(raiz, audio), inicio };
}

async function renderRepartido(raiz, cfg, ffmpeg, geo, partes, salida, audio) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'toma-render-'));
  const total = partes.reduce((s, p) => s + p.cuadros, 0);
  const hechos = partes.map(() => 0);
  const t0 = Date.now();
  const progreso = () => {
    const h = hechos.reduce((x, y) => x + y, 0), seg = (Date.now() - t0) / 1000;
    process.stdout.write(`\r  cuadro ${h}/${total} · ${seg.toFixed(0)} s · ${(h / Math.max(seg, 0.1)).toFixed(1)} cuadros/s · ${partes.length} procesos   `);
  };
  let quietos = 0;
  try {
    const archivos = partes.map((_, i) => path.join(dir, `tramo-${String(i).padStart(2, '0')}.mp4`));
    await Promise.all(partes.map((p, i) => hijo([
      'render', '--segmento', '--desde', String(p.desde), '--hasta', String(p.hasta), '--salida', archivos[i],
      '--escala', String(geo.escala), '--fps', String(geo.fps), '--obturador', String(geo.obturador), '--muestras', String(geo.muestras),
      ...(geo.preset === 'veryfast' ? [] : geo.escala > 1.5 ? ['--4k'] : ['--final']),
    ], { cwd: raiz, alProgreso: (txt) => {
      for (const m of txt.matchAll(/@cuadro (\d+)/g)) hechos[i] = Number(m[1]);
      for (const m of txt.matchAll(/@quietos (\d+)/g)) quietos += Number(m[1]);
      progreso();
    } })));
    // Los tramos tienen los mismos parámetros: se pegan sin recodificar el video.
    const lista = path.join(dir, 'lista.txt');
    fs.writeFileSync(lista, archivos.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n');
    const ff = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lista];
    if (audio) ff.push('-ss', String(audio.inicio), '-i', audio.ruta, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-shortest');
    ff.push('-c:v', 'copy', '-movflags', '+faststart', salida);
    const r = spawnSync(ffmpeg, ff, { stdio: 'inherit' });
    if (r.status !== 0) fallar('ffmpeg no pudo juntar los tramos');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return quietos;
}

async function renderTramo(raiz, cfg, ffmpeg, geo, desde, hasta, salida, audio, esSegmento) {
  const { W, H, fps, obturador, muestras } = geo;
  const { PNG } = requerirDelProyecto(raiz, 'pngjs');
  const total = Math.round((hasta - desde) * fps);
  const abierto = (obturador / 360) / fps;                 // segundos que el obturador queda abierto
  const blur = muestras > 1;

  // Sin blur, los PNG van directo a ffmpeg (decodifica en C); con blur, los cuadros mezclados van crudos.
  const ff = ['-y', '-loglevel', 'error',
    ...(blur ? ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`] : ['-f', 'image2pipe', '-c:v', 'png']),
    '-r', String(fps), '-i', '-'];
  if (audio) ff.push('-ss', String(audio.inicio), '-i', audio.ruta);
  ff.push('-c:v', 'libx264', '-preset', geo.preset, '-crf', String(geo.crf), '-pix_fmt', 'yuv420p', '-r', String(fps));
  if (audio) ff.push('-c:a', 'aac', '-b:a', '256k', '-shortest');
  if (!esSegmento) ff.push('-movflags', '+faststart');
  ff.push(salida);
  const enc = spawn(ffmpeg, ff, { stdio: ['pipe', 'inherit', 'inherit'] });
  const termino = new Promise((ok, mal) => enc.on('close', (c) => (c === 0 ? ok() : mal(new Error(`ffmpeg salió con ${c}`)))));
  const escribir = (buf) => new Promise((ok) => (enc.stdin.write(buf) ? ok() : enc.stdin.once('drain', ok)));

  const s = await abrir(raiz, cfg, { escala: W / cfg.ancho });   // la escala exacta que da W × H
  const acum = blur ? new Float32Array(W * H * 3) : null;
  const salidaFrame = blur ? Buffer.alloc(W * H * 4) : null;
  const t0 = Date.now();
  let quietos = 0;
  try {
    for (let i = 0; i < total; i++) {
      const tc = desde + i / fps;
      if (!blur) {
        await s.seek(tc);
        await escribir(await s.captura());
      } else {
        const tiempos = Array.from({ length: muestras }, (_, k) => Math.max(0, tc + (k / (muestras - 1) - 0.5) * abierto));
        // Si los extremos del obturador dan el mismo cuadro, no hay movimiento: alcanza con una captura.
        await s.seek(tiempos[0]);
        const primera = await s.captura();
        await s.seek(tiempos[tiempos.length - 1]);
        const ultima = await s.captura();
        let capturas;
        if (ultima.equals(primera)) { quietos++; capturas = [primera]; }
        else {
          capturas = [primera];
          for (const t of tiempos.slice(1, -1)) { await s.seek(t); capturas.push(await s.captura()); }
          capturas.push(ultima);
        }
        if (capturas.length === 1) {
          await escribir(PNG.sync.read(capturas[0]).data);
        } else {
          acum.fill(0);
          for (const c of capturas) {
            const d = PNG.sync.read(c).data;
            for (let p = 0, q = 0; p < d.length; p += 4, q += 3) {
              acum[q] += A_LINEAL[d[p]]; acum[q + 1] += A_LINEAL[d[p + 1]]; acum[q + 2] += A_LINEAL[d[p + 2]];
            }
          }
          const k = PASOS / capturas.length;
          for (let p = 0, q = 0; p < salidaFrame.length; p += 4, q += 3) {
            salidaFrame[p] = A_SRGB[(acum[q] * k) | 0];
            salidaFrame[p + 1] = A_SRGB[(acum[q + 1] * k) | 0];
            salidaFrame[p + 2] = A_SRGB[(acum[q + 2] * k) | 0];
            salidaFrame[p + 3] = 255;
          }
          await escribir(salidaFrame);
        }
      }
      if (esSegmento) { if (i % 10 === 9 || i === total - 1) process.stdout.write(`@cuadro ${i + 1}\n`); }
      else if (i % fps === 0 || i === total - 1) {
        const seg = (Date.now() - t0) / 1000;
        process.stdout.write(`\r  cuadro ${i + 1}/${total} · ${seg.toFixed(0)} s · ${((i + 1) / seg).toFixed(1)} cuadros/s   `);
      }
    }
  } finally {
    enc.stdin.end();
    await cerrar(s);
  }
  await termino;
  if (s.errores.length) console.error(`\nAviso: la página tiró errores durante el render: ${s.errores.slice(0, 3).join(' | ')}`);
  return quietos;
}
