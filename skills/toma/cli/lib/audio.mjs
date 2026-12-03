// Audio: decodificar con ffmpeg y leer un tema en números (tempo, golpes, compases, cortes, drop).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, escribirJSON, args, fallar } from './util.mjs';

export const SR = 11025;   // suficiente para ritmo y graves; decodifica rápido
const N = 1024, HOP = 256; // ventana y salto del análisis (≈ 23 ms por cuadro)

export function decodificar(ffmpeg, archivo, { sr = SR, desde = 0, duracion } = {}) {
  const a = ['-v', 'error', '-ss', String(desde), '-i', archivo];
  if (duracion) a.push('-t', String(duracion));
  a.push('-ac', '1', '-ar', String(sr), '-f', 'f32le', '-');
  const r = spawnSync(ffmpeg, a, { maxBuffer: 1 << 30 });
  if (r.status !== 0) fallar(`ffmpeg no pudo leer ${archivo}: ${String(r.stderr).slice(0, 200)}`);
  const b = r.stdout;
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// Envolvente de ataques (flujo espectral en log), energía total y de graves por cuadro.
function envolventes(x) {
  const cuadros = Math.max(0, Math.floor((x.length - N) / HOP));
  const flujo = new Float32Array(cuadros), nivel = new Float32Array(cuadros), graves = new Float32Array(cuadros);
  const ventana = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const binGrave = Math.round((150 * N) / SR);
  let previo = new Float32Array(N / 2);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < cuadros; f++) {
    let e = 0;
    for (let i = 0; i < N; i++) { const v = x[f * HOP + i]; re[i] = v * ventana[i]; im[i] = 0; e += v * v; }
    fft(re, im);
    const mag = new Float32Array(N / 2);
    let s = 0, g = 0;
    for (let k = 1; k < N / 2; k++) {
      mag[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = mag[k] - previo[k];
      if (d > 0) s += d;
      if (k <= binGrave) g += re[k] * re[k] + im[k] * im[k];
    }
    flujo[f] = s; nivel[f] = e / N; graves[f] = g; previo = mag;
  }
  return { flujo, nivel, graves, fps: SR / HOP };
}

const db = (p) => 10 * Math.log10(p + 1e-12);

export function analizarTema(x, { bpmAprox } = {}) {
  const { flujo, nivel, graves, fps } = envolventes(x);
  // Normalizar la envolvente: restar media móvil de ~1 s y recortar negativos.
  const ventana = Math.round(fps);
  const env = new Float32Array(flujo.length);
  let acum = 0;
  for (let i = 0; i < flujo.length; i++) {
    acum += flujo[i] - (i >= ventana ? flujo[i - ventana] : 0);
    env[i] = Math.max(0, flujo[i] - acum / Math.min(i + 1, ventana));
  }

  // Tempo: autocorrelación con un sesgo suave hacia 120 BPM (o hacia el BPM aproximado que se pase).
  const centro = bpmAprox || 120;
  let mejor = { bpm: 0, s: -Infinity };
  const puntaje = (bpm) => {
    const lag = (60 * fps) / bpm, l0 = Math.floor(lag), fr = lag - l0;
    let s = 0;
    for (let i = l0 + 1; i < env.length; i++) s += env[i] * (env[i - l0] * (1 - fr) + env[i - l0 - 1] * fr);
    const peso = Math.exp(-0.5 * (Math.log2(bpm / centro) / (bpmAprox ? 0.15 : 0.9)) ** 2);
    return s * peso;
  };
  for (let bpm = 60; bpm <= 200; bpm += 0.5) { const s = puntaje(bpm); if (s > mejor.s) mejor = { bpm, s }; }
  for (let bpm = mejor.bpm - 0.5; bpm <= mejor.bpm + 0.5; bpm += 0.02) { const s = puntaje(bpm); if (s > mejor.s) mejor = { bpm, s }; }
  const periodoGrueso = (60 * fps) / mejor.bpm;

  // Fase gruesa: el corrimiento que más ataques junta sobre la grilla.
  let fase = 0, mejorFase = -Infinity;
  for (let p = 0; p < periodoGrueso; p += 0.25) {
    let s = 0;
    for (let k = p; k < env.length; k += periodoGrueso) s += env[Math.round(k)] || 0;
    if (s > mejorFase) { mejorFase = s; fase = p; }
  }

  // Ajuste fino: picos de ataque con precisión de sub-cuadro y recta por mínimos cuadrados
  // (tiempo = t0 + k · periodo). Sin esto, 1 % de error en el tempo son 0,2 s de deriva en 20 s.
  // El flujo espectral pica cuando el ataque llega al centro de la ventana y un salto después.
  const corrimiento = (N / 2 + HOP) / SR;
  const orden = [...env].sort((p, q) => p - q);
  const umbral = 0.3 * orden[Math.floor(orden.length * 0.98)];
  const picos = [];
  for (let i = 1; i + 1 < env.length; i++) {
    if (env[i] > umbral && env[i] > env[i - 1] && env[i] >= env[i + 1]) {
      const d = (env[i - 1] - env[i + 1]) / (2 * (env[i - 1] - 2 * env[i] + env[i + 1]) || 1);
      picos.push({ t: (i + d) / fps - HOP / SR + corrimiento, w: env[i] });
    }
  }
  let t0Fino = fase / fps - HOP / SR + corrimiento, P = 60 / mejor.bpm;
  // La ventana crece de a poco: con el tempo grueso, al final del tema un golpe se confunde con un contratiempo.
  for (const hasta of [4, 8, 16, 32, 64, Infinity]) for (let it = 0; it < 3; it++) {
    let sw = 0, sk = 0, st = 0, skk = 0, skt = 0;
    for (const p of picos) {
      if (p.t > hasta) break;
      const k = Math.round((p.t - t0Fino) / P);
      if (Math.abs(p.t - (t0Fino + k * P)) > 0.12 * P) continue;
      sw += p.w; sk += p.w * k; st += p.w * p.t; skk += p.w * k * k; skt += p.w * k * p.t;
    }
    const den = sw * skk - sk * sk;
    if (!sw || Math.abs(den) < 1e-9) break;
    P = (sw * skt - sk * st) / den;
    t0Fino = (st - P * sk) / sw;
  }
  // ¿Grilla en el golpe o en el contratiempo? Los hi-hats dan más flujo; el golpe tiene graves.
  const gravesEn = (desde) => {
    let s = 0;
    for (let t = desde; t * fps < graves.length; t += P) {
      const f = Math.round(t * fps);
      for (let k = f - 2; k <= f + 2; k++) s += graves[k] || 0;
    }
    return s;
  };
  if (gravesEn(t0Fino + P / 2) > 1.3 * gravesEn(t0Fino)) t0Fino += P / 2;
  while (t0Fino - P >= -0.02) t0Fino -= P;
  while (t0Fino < -0.02) t0Fino += P;
  const bpm = +(60 / P).toFixed(2);
  const periodo = P * fps;
  const golpes = [];
  for (let t = t0Fino; t * fps < env.length; t += P) golpes.push(Math.max(0, t));

  // Compás (4/4): de los cuatro desfasajes, el que tiene más graves en el primer tiempo.
  const enGolpe = (serie, t) => serie[Math.min(serie.length - 1, Math.round(t * fps))] || 0;
  let desfase = 0, mejorG = -Infinity;
  for (let d = 0; d < 4; d++) {
    let s = 0;
    for (let i = d; i < golpes.length; i += 4) s += enGolpe(graves, golpes[i]);
    if (s > mejorG) { mejorG = s; desfase = d; }
  }
  // El compás 1 es el primer golpe con sonido en esa posición (no un golpe fantasma antes de que arranque el tema).
  let t0 = golpes[desfase];
  for (let i = desfase; i < golpes.length; i += 4) { if (enGolpe(nivel, golpes[i]) > 1e-5) { t0 = golpes[i]; break; } }

  // Nivel por golpe y por compás.
  const nivelGolpe = golpes.map((t, i) => {
    const a = Math.round(t * fps), b = Math.round((golpes[i + 1] ?? t + periodo / fps) * fps);
    let s = 0, n = 0;
    for (let f = a; f < Math.min(b, nivel.length); f++) { s += nivel[f]; n++; }
    return db(n ? s / n : 0);
  });
  const cuerpo = [...nivelGolpe].sort((a, b) => a - b)[Math.floor(nivelGolpe.length * 0.7)];
  const cortes = [];
  nivelGolpe.forEach((l, i) => { if (l < cuerpo - 15 && golpes[i] > 1) cortes.push(+golpes[i].toFixed(3)); });

  const compases = [];
  for (let i = desfase; i + 3 < golpes.length; i += 4) {
    const ls = nivelGolpe.slice(i, i + 4);
    compases.push({ n: compases.length + 1, t: +golpes[i].toFixed(3), nivel_db: +(ls.reduce((a, b) => a + b) / 4).toFixed(1) });
  }
  // Drop: el compás con el salto más grande de nivel respecto de los 4 anteriores.
  let drop = null, salto = 3;
  for (let i = 4; i < compases.length; i++) {
    const antes = compases.slice(i - 4, i).reduce((a, c) => a + c.nivel_db, 0) / 4;
    if (compases[i].nivel_db - antes > salto) { salto = compases[i].nivel_db - antes; drop = { compas: compases[i].n, t: compases[i].t, salto_db: +salto.toFixed(1) }; }
  }

  return { bpm, primer_golpe: +t0.toFixed(3), segundos_por_golpe: +(60 / bpm).toFixed(4),
           duracion: +(x.length / SR).toFixed(2), compases, cortes, drop };
}

export async function musica(argv) {
  const a = args(argv, { bpm: 'val', desde: 'val', aplicar: 'bool', cada: 'val' });
  const archivo = a._[0];
  if (!archivo) fallar('uso: toma musica <tema.mp3|wav> [--bpm aproximado] [--desde s] [--aplicar] [--cada 4]');
  const { raiz, cfg } = leerProyecto();
  const ruta = path.resolve(archivo);
  if (!fs.existsSync(ruta)) fallar(`no encuentro ${archivo}`);
  const ffmpeg = requerirDelProyecto(raiz, 'ffmpeg-static');
  const desde = Number(a.desde || 0);
  const x = decodificar(ffmpeg, ruta, { desde });
  const r = analizarTema(x, { bpmAprox: a.bpm ? Number(a.bpm) : undefined });

  fs.mkdirSync(path.join(raiz, '.toma'), { recursive: true });
  escribirJSON(path.join(raiz, '.toma', 'musica.json'), { archivo: path.relative(raiz, ruta), desde, ...r });

  console.log(`${path.basename(ruta)} · ${r.duracion} s\n`);
  console.log(`  tempo          ${r.bpm} BPM (${r.segundos_por_golpe} s por golpe, ${(cfg.fps * r.segundos_por_golpe).toFixed(2)} frames a ${cfg.fps} fps)`);
  console.log(`  primer tiempo  ${r.primer_golpe} s (compás 1)`);
  console.log(`  drop           ${r.drop ? `compás ${r.drop.compas}, t=${r.drop.t} s (+${r.drop.salto_db} dB)` : 'no hay un salto claro'}`);
  console.log(`  cortes         ${r.cortes.length ? r.cortes.join(', ') + ' s: pausas del tema; usalas en vez de congelar la imagen' : 'ninguno'}`);
  const visibles = r.compases.filter((c) => c.t < cfg.duracion + desde);
  console.log(`\n  compás  t (s)    nivel`);
  for (const c of visibles.slice(0, 24)) console.log(`  ${String(c.n).padStart(5)}  ${c.t.toFixed(2).padStart(6)}  ${'█'.repeat(Math.max(0, Math.round((c.nivel_db + 60) / 3)))} ${c.nivel_db} dB`);

  if (a.aplicar) {
    const cada = Number(a.cada || 4);
    const nombres = cfg.beats.map((b) => b.nombre);
    const beats = [];
    for (let i = 0, k = 0; ; i += cada, k++) {
      const t = r.primer_golpe + (i * 60) / r.bpm;
      if (t >= cfg.duracion) break;
      beats.push({ t: +(Math.round(t * cfg.fps) / cfg.fps).toFixed(4), nombre: nombres[k] || `b${k + 1}` });
    }
    // Sin beats de relleno: si el tema arranca casi en 0 el primer beat va a 0; si no, hay una entrada.
    if (beats.length && beats[0].t < 0.6) beats[0].t = 0;
    else if (beats.length) beats.unshift({ t: 0, nombre: 'entrada' });
    if (beats.length > 1 && cfg.duracion - beats[beats.length - 1].t < 0.6) beats.pop();
    cfg.audio = path.relative(raiz, ruta);
    cfg.audio_desde = desde;
    cfg.bpm = r.bpm;
    cfg.beats = beats;
    escribirJSON(path.join(raiz, 'toma.json'), cfg);
    console.log(`\ntoma.json: audio, bpm y ${beats.length} beats cada ${cada} golpes desde el primer tiempo. Después variá los largos.`);
  }
  return 0;
}
