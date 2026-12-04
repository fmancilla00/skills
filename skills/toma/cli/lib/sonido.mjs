// toma sonido: genera o toma los efectos, los ubica sobre la imagen y los pasa por un bus de mezcla fijo.
// Lo que antes eran reglas (pico un frame después, tomas que varían, una sola sala, música que se agacha,
// compresión de pegamento, -14 LUFS, true peak) lo hace el código, igual en cada pieza.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, escribirJSON, leerJSON, args, fallar, imprimirReporte } from './util.mjs';
import { abrir, cerrar } from './navegador.mjs';
import { SR, MATERIALES, VARIANTES, SALA_POR_DEFECTO, azar, semillaDe, respuestaSala, convolver, escribirWav, patronATiempos } from './sintesis.mjs';

export const SONIDO_EJEMPLO = {
  _ayuda: 'Cada efecto se sintetiza ("sintesis": material, "params": {...}) o sale de grabaciones ("archivos": [...], rotan solas). "base": "ruta/a/otro-sonido.json" hereda efectos y ajustes de una paleta compartida. Eventos: { t | beat + mas, efecto, db, pan, pan_a, intensidad, sala, ritmo, acentos, ...parámetros del material }. ritmo: [0, 0.25, ...] (s) o { patron: "X..xX..x", bpm: 120, por_pulso: 4 }. La comp también puede exponer window.__toma.eventos.',
  musica: null,
  efectos: {
    golpe: { sintesis: 'golpe', db: -4 },
    aterrizaje: { sintesis: 'aterrizaje', db: -8 },
    clic: { sintesis: 'clic', db: -12 },
    tecla: { sintesis: 'tecla', db: -16 },
    aire: { sintesis: 'aire', db: -10 },
    vidrio: { sintesis: 'vidrio', db: -14 },
    pop: { sintesis: 'pop', db: -12 },
    papel: { sintesis: 'papel', db: -16 },
    subida: { sintesis: 'subida', db: -10 },
    brillo: { sintesis: 'brillo', db: -16 },
    aviso: { sintesis: 'aviso', db: -14 },
    silbato: { sintesis: 'silbato', db: -14 },
    pelota: { sintesis: 'pelota', db: -8 },
    red: { sintesis: 'red', db: -14 },
    bombo: { sintesis: 'bombo', db: -8 },
    caja: { sintesis: 'caja', db: -12 },
    redoble: { sintesis: 'redoble', db: -12 },
    hinchada: { sintesis: 'hinchada', db: -14 },
    aplauso: { sintesis: 'aplauso', db: -16 },
    moneda: { sintesis: 'moneda', db: -14 },
    salto: { sintesis: 'salto', db: -16 },
    motivo: { sintesis: 'motivo', db: -12 },
  },
  eventos: [],
  eventos_de_la_comp: true,
  desfase_frames: 1,
  sala: { t60: 1.1, predelay: 0.012, oscuridad: 0.6 },
  agacharse_db: 6,
  lufs: -14,
  true_peak: -1,
};

function ffmpegCorrer(ffmpeg, a) {
  const r = spawnSync(ffmpeg, a, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) fallar(`ffmpeg falló: ${(r.stderr || '').split('\n').filter(Boolean).slice(-3).join(' | ')}`);
  return r.stderr || '';
}

export function medir(ffmpeg, archivo) {
  const err = ffmpegCorrer(ffmpeg, ['-hide_banner', '-nostats', '-i', archivo, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const resumen = err.slice(err.lastIndexOf('Summary'));
  const I = resumen.match(/I:\s+(-?[\d.]+|-inf) LUFS/);
  const P = resumen.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/);
  return { lufs: I ? Number(I[1]) : null, true_peak: P ? Number(P[1]) : null };
}

function decodificarEstereo(ffmpeg, ruta) {
  const r = spawnSync(ffmpeg, ['-v', 'error', '-i', ruta, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) fallar(`ffmpeg no pudo leer ${ruta}`);
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
  const L = new Float32Array(x.length / 2), R = new Float32Array(x.length / 2);
  for (let i = 0; i < L.length; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; }
  return [L, R];
}

// Claves de un evento que son de la mezcla y no parámetros del material.
const RESERVADAS = new Set(['t', 'beat', 'mas', 'efecto', 'tipo', 'db', 'pan', 'pan_a', 'intensidad', 'sala', 'ritmo', 'acentos', 'imagen', 'def', 'indice', 'deRitmo']);

const paneo = (p) => { const a = ((Math.max(-1, Math.min(1, p)) + 1) * Math.PI) / 4; return [Math.cos(a) * Math.SQRT2, Math.sin(a) * Math.SQRT2]; };

// Resuelve los eventos a tiempos y definiciones.
function resolver(S, cfg, eventos, avisos) {
  const beat = Object.fromEntries(cfg.beats.map((b) => [b.nombre, b.t]));
  const desfase = (S.desfase_frames || 0) / cfg.fps;
  const usos = {}, out = [];
  for (const e of eventos) {
    let t = e.t;
    if (t === undefined && e.beat !== undefined) {
      if (beat[e.beat] === undefined) { avisos.push(`evento con beat desconocido "${e.beat}"`); continue; }
      t = beat[e.beat] + (e.mas || 0);
    }
    const nombre = e.efecto || e.tipo;
    const ef = S.efectos[nombre];
    if (!ef) { avisos.push(`efecto "${nombre}" no está definido en sonido.json`); continue; }
    if (typeof t !== 'number' || t < 0 || t >= cfg.duracion) { avisos.push(`evento "${nombre}" en t=${t} queda fuera de la pieza`); continue; }
    // ritmo: el mismo efecto repetido en un patrón; cada golpe es una toma distinta.
    const golpes = !e.ritmo ? [{ t: 0, db: 0 }]
      : Array.isArray(e.ritmo) ? e.ritmo.map((dt, k) => ({ t: dt, db: e.acentos ? e.acentos[k % e.acentos.length] : 0 }))
      : patronATiempos(e.ritmo.patron || 'x', e.ritmo.bpm || 120, e.ritmo.por_pulso || 4).map((g) => ({ t: g.t, db: g.acento ? 0 : (e.ritmo.debil_db ?? -6) }));
    golpes.forEach((g, k) => {
      const tg = t + g.t;
      if (tg >= cfg.duracion) return;
      const i = (usos[nombre] = (usos[nombre] ?? -1) + 1);
      const { ritmo, acentos, ...resto } = e;
      out.push({ ...resto, t: tg + desfase, imagen: tg, efecto: nombre, def: ef, indice: i, db: (e.db || 0) + g.db, deRitmo: k > 0 });
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Arma en memoria el stem seco y el envío a la sala (ya convolucionado).
function armarStems(ffmpeg, raiz, S, eventos, dur, avisos) {
  const n = Math.round(dur * SR);
  const seco = [new Float32Array(n), new Float32Array(n)], envio = [new Float32Array(n), new Float32Array(n)];
  const cache = new Map();
  const detalle = [];
  for (const e of eventos) {
    const ef = e.def;
    let L, R, fuente;
    if (ef.archivos?.length) {
      const archivo = ef.archivos[e.indice % ef.archivos.length];
      const ruta = path.resolve(raiz, archivo);
      if (!fs.existsSync(ruta)) { avisos.push(`no existe ${archivo}`); continue; }
      if (!cache.has(ruta)) cache.set(ruta, decodificarEstereo(ffmpeg, ruta));
      [L, R] = cache.get(ruta);
      fuente = path.basename(archivo);
      if (ef.archivos.length < 2 && e.indice > 0) avisos.push(`"${e.efecto}" suena varias veces con una sola grabación: sumá tomas o usá síntesis`);
    } else {
      const nombreMat = ef.sintesis || e.efecto;
      const material = MATERIALES[nombreMat];
      if (!material) { avisos.push(`material de síntesis desconocido: ${nombreMat}`); continue; }
      // Todo lo que el evento trae y no es de la mezcla llega al material como parámetro (animo, golpe, notas…).
      const params = { ...(ef.params || {}) };
      for (const [k, v] of Object.entries(e)) if (!RESERVADAS.has(k) && v !== undefined) params[k] = v;
      if (e.intensidad !== undefined) params.brillo = 0.5 + 0.5 * e.intensidad;   // más fuerte también es más brillante
      L = R = material(params, azar(semillaDe(e.efecto, e.indice, e.imagen.toFixed(3))));
      fuente = `síntesis:${nombreMat}`;
    }
    const db = (ef.db || 0) + (e.db || 0) + (e.intensidad !== undefined ? 20 * Math.log10(Math.max(0.05, e.intensidad)) : 0);
    const g = 10 ** (db / 20);
    const sala = e.sala ?? ef.sala ?? SALA_POR_DEFECTO[ef.sintesis || e.efecto] ?? 0.2;
    const p0 = e.pan ?? ef.pan ?? 0, p1 = e.pan_a ?? p0;
    const i0 = Math.round(e.t * SR);
    for (let i = 0; i < L.length && i0 + i < n; i++) {
      const [gl, gr] = paneo(p0 + (p1 - p0) * (i / L.length));
      const l = L[i] * g * gl, r = R[i] * g * gr;
      seco[0][i0 + i] += l; seco[1][i0 + i] += r;
      envio[0][i0 + i] += l * sala; envio[1][i0 + i] += r * sala;
    }
    detalle.push({ imagen: e.imagen, t: e.t, efecto: e.efecto, fuente, db: +db.toFixed(1), pan: p0 === p1 ? p0 : `${p0}→${p1}`, sala, deRitmo: !!e.deRitmo });
  }
  const [irL, irR] = respuestaSala(S.sala || {});
  return { seco, sala: [convolver(envio[0], irL), convolver(envio[1], irR)], detalle };
}

// El bus: igual para todas las piezas.
function bus(ffmpeg, S, { secoWav, salaWav, musica, raiz, dur, salida, tmpDir }) {
  const entradas = ['-i', secoWav, '-i', salaWav];
  const f = [
    '[0:a]asplit=2[seco][llave]',
    // Seco: sin subgraves inútiles, un poco menos de barro en los medios graves.
    '[seco]highpass=f=32,equalizer=f=320:t=q:w=1.1:g=-1.5[secoq]',
    // Sala: oscura y sin graves, para que sume espacio y no barro.
    '[1:a]highpass=f=220,lowpass=f=8500[salaq]',
  ];
  let suma = '[secoq][salaq]amix=inputs=2:normalize=0[sfx]';
  if (musica) {
    entradas.push('-i', path.resolve(raiz, musica.archivo));
    const fin = musica.fundido_salida ?? 1.2;
    f.push(`[2:a]atrim=start=${musica.desde || 0},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=stereo,` +
           `highpass=f=28,volume=${musica.db ?? -4}dB,afade=t=out:st=${Math.max(0, dur - fin)}:d=${fin},apad[mus]`);
    const ratio = Math.max(1.5, 1 + (S.agacharse_db || 0) / 3);
    // La música se agacha bajo cada efecto y vuelve sola.
    f.push(`[mus][llave]sidechaincompress=threshold=0.03:ratio=${ratio}:attack=5:release=260[musd]`);
    suma = '[secoq][salaq][musd]amix=inputs=3:normalize=0[sfx]';
  } else {
    f.push('[llave]anullsink');
  }
  f.push(suma);
  // Pegamento: compresión suave de bus y un poco de aire arriba.
  f.push(`[sfx]acompressor=threshold=0.1:ratio=2:attack=12:release=180:knee=4:makeup=1.4,treble=g=1.5:f=9500:t=s:w=0.6,apad,atrim=0:${dur},asetpts=PTS-STARTPTS[pre]`);
  const pre = path.join(tmpDir, 'bus-pre.wav');
  ffmpegCorrer(ffmpeg, ['-y', '-hide_banner', ...entradas, '-filter_complex', f.join(';'), '-map', '[pre]', '-c:a', 'pcm_f32le', pre]);

  // Loudness en dos pasadas + limitador con sobremuestreo; después, corrección fina de ganancia.
  const techo = Math.pow(10, (S.true_peak - 1) / 20).toFixed(4);
  const limitar = `aresample=192000,alimiter=limit=${techo}:attack=1:release=50:level=false,aresample=${SR}`;
  const p1 = ffmpegCorrer(ffmpeg, ['-hide_banner', '-i', pre, '-af', `loudnorm=I=${S.lufs}:TP=${S.true_peak}:LRA=11:print_format=json`, '-f', 'null', '-']);
  const j = JSON.parse(p1.slice(p1.lastIndexOf('{'), p1.lastIndexOf('}') + 1));
  ffmpegCorrer(ffmpeg, ['-y', '-hide_banner', '-i', pre, '-af',
    `loudnorm=I=${S.lufs}:TP=${S.true_peak}:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,${limitar}`,
    '-c:a', 'pcm_s24le', salida]);
  let m = medir(ffmpeg, salida);
  for (let v = 0; v < 2 && m.lufs !== null && Math.abs(m.lufs - S.lufs) > 0.5; v++) {
    const tmp = path.join(tmpDir, 'bus-ajuste.wav');
    fs.copyFileSync(salida, tmp);
    ffmpegCorrer(ffmpeg, ['-y', '-hide_banner', '-i', tmp, '-af', `volume=${(S.lufs - m.lufs).toFixed(2)}dB,${limitar}`, '-c:a', 'pcm_s24le', salida]);
    m = medir(ffmpeg, salida);
  }
  return m;
}

function espectrograma(ffmpeg, wav, png) {
  ffmpegCorrer(ffmpeg, ['-y', '-hide_banner', '-i', wav, '-lavfi', 'showspectrumpic=s=1400x500:legend=1:scale=log:fscale=log:color=viridis', png]);
}

export async function comando(argv) {
  const a = args(argv, { salida: 'val', 'sin-comp': 'bool', paleta: 'bool', espectro: 'bool', solo: 'val' });
  const { raiz, cfg } = leerProyecto();
  const ffmpeg = requerirDelProyecto(raiz, 'ffmpeg-static');
  const tmpDir = path.join(raiz, '.toma');
  fs.mkdirSync(tmpDir, { recursive: true });
  const rutaCfg = path.join(raiz, 'sonido.json');
  if (!fs.existsSync(rutaCfg)) escribirJSON(rutaCfg, SONIDO_EJEMPLO);
  const propio = leerJSON(rutaCfg);
  // "base": una paleta compartida (por ejemplo, la de la marca) de la que el proyecto hereda efectos y ajustes.
  let base = {};
  if (propio.base) {
    const rutaBase = path.resolve(raiz, propio.base);
    if (!fs.existsSync(rutaBase)) fallar(`no existe la paleta base ${propio.base}`);
    base = leerJSON(rutaBase);
    // Las grabaciones de la base se resuelven desde su carpeta, no desde el proyecto.
    for (const ef of Object.values(base.efectos || {})) if (ef.archivos) ef.archivos = ef.archivos.map((a) => path.resolve(path.dirname(rutaBase), a));
    delete base.eventos;
  }
  const S = { ...SONIDO_EJEMPLO, ...base, ...propio, efectos: { ...SONIDO_EJEMPLO.efectos, ...(base.efectos || {}), ...(propio.efectos || {}) } };
  const avisos = [];

  // --paleta: cada material tres veces por el mismo bus, para escucharlos y mirar su espectro.
  if (a.paleta) {
    // Con --solo silbato,hinchada se escucha una parte; los materiales con variantes las tocan todas.
    const solo = a.solo ? String(a.solo).split(',') : null;
    const nombres = Object.keys(MATERIALES).filter((nm) => !solo || solo.includes(nm)), eventos = [], orden = [];
    let t = 0.3;
    for (const nm of nombres) {
      const variantes = VARIANTES[nm] || [{}, {}, {}];
      variantes.forEach((v, k) => {
        const largo = MATERIALES[nm](v, azar(1)).length / SR;
        eventos.push({ t, efecto: nm, pan: variantes.length === 3 ? (k - 1) * 0.4 : 0, ...v });
        orden.push(`${nm}${Object.keys(v).length ? ` ${JSON.stringify(v)}` : ''}`);
        t += Math.max(0.7, largo + 0.25);
      });
      t += 0.5;
    }
    const Sp = { ...S, efectos: Object.fromEntries(nombres.map((nm) => [nm, { sintesis: nm, db: -6 }])), musica: null, desfase_frames: 0 };
    const dur = t + 1;
    const res = resolver(Sp, { ...cfg, duracion: dur }, eventos, avisos);
    const { seco, sala } = armarStems(ffmpeg, raiz, Sp, res, dur, avisos);
    const secoWav = path.join(tmpDir, 'paleta-seco.wav'), salaWav = path.join(tmpDir, 'paleta-sala.wav');
    escribirWav(secoWav, ...seco, fs); escribirWav(salaWav, ...sala, fs);
    const salida = path.join(tmpDir, 'paleta.wav');
    const m = bus(ffmpeg, Sp, { secoWav, salaWav, musica: null, raiz, dur, salida, tmpDir });
    espectrograma(ffmpeg, salida, path.join(tmpDir, 'paleta.png'));
    console.log(`Paleta, en este orden:\n  ${orden.join('\n  ')}\n→ ${salida}`);
    console.log(`Espectrograma → ${path.join(tmpDir, 'paleta.png')}\n${m.lufs} LUFS, pico ${m.true_peak} dBFS`);
    return 0;
  }

  // 1. Eventos: los de sonido.json y los que declara la composición.
  let eventos = S.eventos.map((e) => ({ ...e }));
  if (S.eventos_de_la_comp && !a['sin-comp']) {
    const s = await abrir(raiz, cfg);
    try { eventos = eventos.concat(await s.page.evaluate(() => (window.__toma && window.__toma.eventos) || [])); }
    finally { await cerrar(s); }
  }
  const res = resolver(S, cfg, eventos, avisos);
  const musica = S.musica && (typeof S.musica === 'string' ? { archivo: S.musica } : S.musica);
  if (musica && !fs.existsSync(path.resolve(raiz, musica.archivo))) fallar(`no existe la música ${musica.archivo}`);
  if (!res.length && !musica) {
    imprimirReporte('toma sonido', [{ titulo: 'Nada para mezclar', estado: 'alerta', valor: 0, hallazgos: avisos,
      consejo: 'Declará window.__toma.eventos en la comp (cada impacto o contacto que el ojo sigue) o agregá eventos/música en sonido.json.' }]);
    return 1;
  }

  // 2. Stems y bus.
  const { seco, sala, detalle } = armarStems(ffmpeg, raiz, S, res, cfg.duracion, avisos);
  const secoWav = path.join(tmpDir, 'sfx-seco.wav'), salaWav = path.join(tmpDir, 'sfx-sala.wav');
  escribirWav(secoWav, ...seco, fs); escribirWav(salaWav, ...sala, fs);
  const destino = path.resolve(a.salida || path.join(raiz, 'render', 'mezcla.wav'));
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const m = bus(ffmpeg, S, { secoWav, salaWav, musica, raiz, dur: cfg.duracion, salida: destino, tmpDir });
  if (a.espectro) espectrograma(ffmpeg, destino, path.join(tmpDir, 'mezcla.png'));

  cfg.mezcla = path.relative(raiz, destino).split(path.sep).join("/");   // con / para que el json sirva en cualquier sistema
  escribirJSON(path.join(raiz, 'toma.json'), cfg);
  escribirJSON(path.join(tmpDir, 'sonido.json'), { eventos: detalle, medicion: m, avisos });

  // Densidad: muchos eventos por segundo es una tragamonedas, no una mezcla.
  const porSeg = detalle.filter((e) => !e.deRitmo).length / cfg.duracion;   // un patrón cuenta como un evento
  const pegados = [];
  for (let i = 1; i < detalle.length; i++) {
    const a0 = detalle[i - 1], a1 = detalle[i];
    if (a0.efecto === a1.efecto && a1.imagen - a0.imagen < 0.12 && a0.efecto !== 'tecla' && !a1.deRitmo) pegados.push(`${a1.efecto} en ${a0.imagen.toFixed(2)} y ${a1.imagen.toFixed(2)} s`);
  }

  console.log('Eventos (imagen → pico de sonido):');
  for (const e of detalle) console.log(`  ${e.imagen.toFixed(3).padStart(7)} s → ${e.t.toFixed(3)} s  ${e.efecto.padEnd(11)} ${e.fuente.padEnd(20)} ${String(e.db).padStart(5)} dB  pan ${e.pan}  sala ${e.sala}`);
  console.log('');
  const alertas = imprimirReporte('toma sonido', [
    { titulo: 'Loudness integrado', estado: m.lufs !== null && Math.abs(m.lufs - S.lufs) <= 1 ? 'ok' : 'alerta', valor: `${m.lufs} LUFS`, detalle: `objetivo ${S.lufs}` },
    { titulo: 'True peak', estado: m.true_peak !== null && m.true_peak <= S.true_peak + 0.3 ? 'ok' : 'alerta', valor: `${m.true_peak} dBFS`, detalle: `máximo ${S.true_peak}` },
    { titulo: 'Densidad de efectos', estado: porSeg > 4 ? 'alerta' : 'ok', valor: `${porSeg.toFixed(1)} por segundo`,
      consejo: 'Que suene lo que el ojo sigue, no cada cosa que se mueve. Agrupá o sacá eventos.' },
    { titulo: 'El mismo efecto pegado a sí mismo', estado: pegados.length ? 'alerta' : 'ok', valor: pegados.length, hallazgos: pegados,
      consejo: 'Dos iguales a menos de 120 ms suenan a eco. Uno solo, o materiales distintos.' },
    { titulo: 'Avisos', estado: avisos.length ? 'alerta' : 'ok', valor: avisos.length, hallazgos: [...new Set(avisos)] },
  ]);
  console.log(`\nMezcla → ${destino}${a.espectro ? `\nEspectrograma → ${path.join(tmpDir, 'mezcla.png')}` : ''}\n\`toma render\` la usa sola.`);
  return alertas ? 1 : 0;
}
