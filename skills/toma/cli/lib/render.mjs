// toma render: frame por frame, con motion blur de obturador real (promedio en luz lineal).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, args, fallar } from './util.mjs';
import { abrir, cerrar } from './navegador.mjs';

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

export async function comando(argv) {
  const a = args(argv, { final: 'bool', fps: 'val', obturador: 'val', muestras: 'val', salida: 'val',
                         audio: 'val', desde: 'val', hasta: 'val', escala: 'val' });
  const { raiz, cfg } = leerProyecto();
  const { PNG } = requerirDelProyecto(raiz, 'pngjs');
  const ffmpeg = requerirDelProyecto(raiz, 'ffmpeg-static');

  const final = !!a.final;
  const fps = Number(a.fps || (final ? 60 : cfg.fps));
  // --escala 0.333 da un 360p para revisar rápido; el final siempre es 2 (4K desde 1080p).
  const escala = a.escala ? Number(a.escala) : final ? 2 : 1;
  const obturador = Number(a.obturador ?? 180);            // grados; 0 = sin blur
  const muestras = obturador > 0 ? Number(a.muestras || (final ? 8 : 4)) : 1;
  const desde = Number(a.desde || 0), hasta = Number(a.hasta || cfg.duracion);
  const salida = path.resolve(a.salida || path.join(raiz, 'render', `${cfg.nombre}-${final ? 'final' : 'borrador'}.mp4`));
  // Prioridad: --audio, la mezcla de `toma sonido`, y si no, la música cruda de toma.json.
  const audio = a.audio || cfg.mezcla || cfg.audio;
  const inicioAudio = desde + (!a.audio && !cfg.mezcla && cfg.audio ? cfg.audio_desde || 0 : 0);
  if (audio && !fs.existsSync(path.resolve(raiz, audio))) fallar(`no encuentro el audio ${audio}`);
  fs.mkdirSync(path.dirname(salida), { recursive: true });

  const par = (x) => 2 * Math.round(x / 2);              // yuv420p pide lados pares
  const W = par(cfg.ancho * escala), H = par(cfg.alto * escala);
  const total = Math.round((hasta - desde) * fps);
  const abierto = (obturador / 360) / fps;                 // segundos que el obturador queda abierto

  const ff = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-'];
  if (audio) ff.push('-ss', String(inicioAudio), '-i', path.resolve(raiz, audio));
  ff.push('-c:v', 'libx264', '-preset', final ? 'slow' : 'veryfast', '-crf', final ? '14' : '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  if (audio) ff.push('-c:a', 'aac', '-b:a', '256k', '-shortest');
  ff.push(salida);
  const enc = spawn(ffmpeg, ff, { stdio: ['pipe', 'inherit', 'inherit'] });
  const termino = new Promise((ok, mal) => enc.on('close', (c) => (c === 0 ? ok() : mal(new Error(`ffmpeg salió con ${c}`)))));
  const escribir = (buf) => new Promise((ok) => (enc.stdin.write(buf) ? ok() : enc.stdin.once('drain', ok)));

  const s = await abrir(raiz, cfg, { escala: W / cfg.ancho });   // la escala exacta que da W × H
  const acum = new Float32Array(W * H * 3);
  const salidaFrame = Buffer.alloc(W * H * 4);
  const t0 = Date.now();
  let estaticos = 0;
  try {
    for (let i = 0; i < total; i++) {
      const tc = desde + i / fps;
      const tiempos = muestras === 1 ? [tc]
        : Array.from({ length: muestras }, (_, k) => Math.max(0, tc + (k / (muestras - 1) - 0.5) * abierto));

      // Si los extremos del obturador dan el mismo frame, no hay movimiento: alcanza con una captura.
      await s.seek(tiempos[0]);
      const primera = await s.page.screenshot({ type: 'png' });
      let capturas = [primera];
      if (muestras > 1) {
        await s.seek(tiempos[tiempos.length - 1]);
        const ultima = await s.page.screenshot({ type: 'png' });
        if (ultima.equals(primera)) { estaticos++; }
        else {
          capturas = [primera];
          for (const t of tiempos.slice(1, -1)) { await s.seek(t); capturas.push(await s.page.screenshot({ type: 'png' })); }
          capturas.push(ultima);
        }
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
      if (i % fps === 0 || i === total - 1) {
        const seg = (Date.now() - t0) / 1000;
        process.stdout.write(`\r  frame ${i + 1}/${total} · ${seg.toFixed(0)} s · ${((i + 1) / seg).toFixed(1)} fps de render   `);
      }
    }
  } finally {
    enc.stdin.end();
    await cerrar(s);
  }
  await termino;
  if (s.errores.length) console.log(`\nAviso: la página tiró errores durante el render: ${s.errores.slice(0, 3).join(' | ')}`);
  console.log(`\n${final ? 'Final' : 'Borrador'} ${W}×${H} @ ${fps} fps, obturador ${obturador}° (${muestras} submuestras; ${estaticos} frames quietos sin blur) → ${salida}`);
  if (!final) console.log('Cuando el corte esté aprobado: `toma render --final` (4K60).');
  return 0;
}
