// Síntesis de efectos: materiales con capas (transitorio + cuerpo + cola), parciales inarmónicos y ruido
// coloreado. Cada llamada recibe un generador con semilla: el mismo evento suena igual en cada render,
// y dos eventos del mismo material nunca suenan idénticos.
export const SR = 48000;

export function azar(semilla) {
  let a = (semilla >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
export const semillaDe = (...xs) => xs.join('|').split('').reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const varia = (rnd, cuanto) => 1 + (rnd() * 2 - 1) * cuanto;
const muestras = (s) => Math.max(1, Math.round(s * SR));

// ---------------- primitivas ----------------
export function ruidoBlanco(n, rnd) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1; return x; }
export function ruidoRosa(n, rnd) {
  const x = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  return x;
}

// Biquad RBJ. f puede ser número o función del índice (filtro que barre; coeficientes cada 32 muestras).
export function biquad(x, tipo, f, q = 0.707, ganDb = 0) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
  const coef = (fc) => {
    const w = (2 * Math.PI * Math.min(fc, SR * 0.45)) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (ganDb / 40);
    let n0, n1, n2, d0, d1, d2;
    if (tipo === 'lp') { n0 = (1 - c) / 2; n1 = 1 - c; n2 = n0; d0 = 1 + al; d1 = -2 * c; d2 = 1 - al; }
    else if (tipo === 'hp') { n0 = (1 + c) / 2; n1 = -(1 + c); n2 = n0; d0 = 1 + al; d1 = -2 * c; d2 = 1 - al; }
    else if (tipo === 'bp') { n0 = al; n1 = 0; n2 = -al; d0 = 1 + al; d1 = -2 * c; d2 = 1 - al; }
    else { n0 = 1 + al * A; n1 = -2 * c; n2 = 1 - al * A; d0 = 1 + al / A; d1 = -2 * c; d2 = 1 - al / A; } // pico
    b0 = n0 / d0; b1 = n1 / d0; b2 = n2 / d0; a1 = d1 / d0; a2 = d2 / d0;
  };
  const barre = typeof f === 'function';
  if (!barre) coef(f);
  for (let i = 0; i < x.length; i++) {
    if (barre && i % 32 === 0) coef(f(i));
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

// Envolvente ataque-caída exponencial (segundos).
export function env(n, ataque, caida, retardo = 0) {
  const e = new Float32Array(n), r0 = Math.round(retardo * SR);
  for (let i = r0; i < n; i++) { const t = (i - r0) / SR; e[i] = (1 - Math.exp(-t / Math.max(ataque, 1e-4))) * Math.exp(-t / caida); }
  return e;
}
const por = (x, e, g = 1) => { for (let i = 0; i < x.length; i++) x[i] *= e[i] * g; return x; };
const sumar = (y, x, g = 1, desde = 0) => { for (let i = 0; i < x.length && i + desde < y.length; i++) y[i + desde] += x[i] * g; return y; };
const saturar = (x, k) => { const d = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / d; return x; };
function normalizar(x, pico = 0.9) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= pico / m; return x; }
function fundido(x, s = 0.004) { const n = Math.min(x.length, muestras(s)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; }

// Banco modal: parciales [frecuencia, amplitud, caída en s], con fase al azar.
function modal(n, parciales, rnd) {
  const y = new Float32Array(n);
  for (const [f, a, d] of parciales) {
    if (f >= SR * 0.45) continue;
    const w = (2 * Math.PI * f) / SR, ph = rnd() * 2 * Math.PI, k = Math.exp(-1 / (d * SR));
    // Rampa de 0,6 ms: con fase al azar, arrancar de golpe es un clic de banda completa.
    const rampa = Math.max(1, Math.round(0.0006 * SR));
    let amp = a;
    for (let i = 0; i < n; i++) { y[i] += amp * Math.min(1, i / rampa) * Math.sin(w * i + ph); amp *= k; }
  }
  return y;
}
// Oscilador con frecuencia variable (función de t en s).
function barrido(n, fDeT, rnd) {
  const y = new Float32Array(n);
  let ph = 0;   // arranca en cero: sin discontinuidad
  rnd();
  for (let i = 0; i < n; i++) { ph += (2 * Math.PI * fDeT(i / SR)) / SR; y[i] = Math.sin(ph); }
  return y;
}

// ---------------- materiales ----------------
// Cada uno: (params, rnd) → Float32Array mono a 48 kHz, pico ~0.9. params.tono escala la afinación (1 = natural).
export const MATERIALES = {
  // Impacto con peso: sub con caída de tono saturado + cuerpo de ruido + chasquido.
  golpe(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.04), d = 0.9 * (p.largo || 1), n = muestras(d);
    const sub = saturar(por(barrido(n, (t) => 46 * k + 70 * k * Math.exp(-t / 0.035), rnd), env(n, 0.001, 0.32 * (p.largo || 1))), 1.8);
    const cuerpo = por(biquad(ruidoRosa(n, rnd), 'lp', 700 * k, 0.8), env(n, 0.0005, 0.06 * varia(rnd, 0.2)));
    const chasq = por(biquad(ruidoBlanco(n, rnd), 'hp', 3200, 0.7), env(n, 0.0002, 0.0035));
    const y = sumar(sumar(sub, cuerpo, 0.55), chasq, 0.25 * (p.brillo ?? 1));
    return fundido(normalizar(y));
  },
  // Algo que se apoya: más corto, sin chasquido, con fieltro.
  aterrizaje(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.05), n = muestras(0.45);
    const sub = saturar(por(barrido(n, (t) => 58 * k + 34 * k * Math.exp(-t / 0.03), rnd), env(n, 0.002, 0.13)), 1.3);
    const fieltro = por(biquad(ruidoRosa(n, rnd), 'lp', 1100 * k, 0.6), env(n, 0.001, 0.035));
    return fundido(normalizar(sumar(sub, fieltro, 0.45)));
  },
  // Clic de interfaz o de mouse: transitorio + cuerpo plástico. doble: bajada y subida a 55–70 ms.
  clic(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.06), n = muestras(p.doble ? 0.16 : 0.08);
    const uno = (desde, g) => {
      const m = muestras(0.06);
      const tr = por(biquad(ruidoBlanco(m, rnd), 'hp', 2600, 0.8), env(m, 0.0001, 0.0014));
      const cu = modal(m, [[2100 * k, 0.5, 0.011], [3350 * k, 0.3, 0.007], [4870 * k, 0.18, 0.004]], rnd);
      sumar(y, sumar(tr, cu, 0.7), g, desde);
    };
    const y = new Float32Array(n);
    uno(0, 1);
    if (p.doble) uno(muestras(0.055 + rnd() * 0.015), 0.6);
    return fundido(normalizar(y));
  },
  // Tecla: golpe sordo de la tecla + roce. Varía bastante entre llamadas.
  tecla(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.12), n = muestras(0.09);
    const thock = modal(n, [[240 * k, 0.6, 0.022], [510 * k, 0.35, 0.012], [890 * k, 0.2, 0.007]], rnd);
    const roce = por(biquad(ruidoBlanco(n, rnd), 'bp', 1900 * varia(rnd, 0.2), 1.1), env(n, 0.0002, 0.005));
    return fundido(normalizar(sumar(thock, roce, 0.8 * varia(rnd, 0.2))));
  },
  // Vidrio / toque afinado: parciales inarmónicos de barra, un leve batido y un transitorio.
  vidrio(p, rnd) {
    const f = (p.f || 880) * (p.tono || 1) * varia(rnd, 0.003), d = (p.largo || 1) * varia(rnd, 0.1), n = muestras(1.6 * d);
    const y = modal(n, [[f, 1, 0.9 * d], [f * 1.0025, 0.35, 0.7 * d], [f * 2.76, 0.42, 0.32 * d], [f * 5.4, 0.2, 0.14 * d], [f * 8.93, 0.08, 0.06 * d]], rnd);
    const tr = por(biquad(ruidoBlanco(n, rnd), 'hp', 4500, 0.7), env(n, 0.0001, 0.0018));
    return fundido(normalizar(sumar(y, tr, 0.25 * (p.brillo ?? 1))), 0.02);
  },
  // Pop redondeado: resonancia que sube mientras se cierra.
  pop(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.08), n = muestras(0.14);
    const y = por(barrido(n, (t) => 280 * k + 700 * k * (1 - Math.exp(-t / 0.025)), rnd), env(n, 0.0015, 0.035));
    const aire = por(biquad(ruidoBlanco(n, rnd), 'bp', 1200 * k, 2), env(n, 0.0005, 0.01));
    return fundido(normalizar(sumar(y, aire, 0.2)));
  },
  // Whoosh: ruido rosa por un pasabanda que barre; la forma tiene el pico tarde (llega).
  aire(p, rnd) {
    const d = (p.largo || 0.6) * varia(rnd, 0.06), n = muestras(d), f0 = (p.desde || 260) * varia(rnd, 0.1), f1 = (p.hasta || 2400) * varia(rnd, 0.1);
    const forma = p.forma ?? 0.65;
    const curva = (i) => f0 * (f1 / f0) ** (i / n);
    const a = biquad(ruidoRosa(n, rnd), 'bp', curva, 1.3);
    const cuerpo = biquad(ruidoRosa(n, rnd), 'lp', (i) => 180 + 220 * (i / n), 0.7);
    const e = new Float32Array(n);
    for (let i = 0; i < n; i++) { const u = i / n; e[i] = u < forma ? Math.sin((Math.PI / 2) * (u / forma)) ** 2 : Math.cos((Math.PI / 2) * ((u - forma) / (1 - forma))) ** 1.5; }
    const y = sumar(por(a, e), por(cuerpo, e), 0.35);
    return fundido(normalizar(biquad(y, 'lp', 7000, 0.7)), 0.01);
  },
  // Papel / roce: granos cortos de ruido en agudos.
  papel(p, rnd) {
    const d = p.largo || 0.35, n = muestras(d), y = new Float32Array(n);
    const granos = Math.round(14 * d / 0.35 * varia(rnd, 0.2));
    for (let g = 0; g < granos; g++) {
      const m = muestras(0.004 + rnd() * 0.018);
      const gr = por(biquad(ruidoBlanco(m, rnd), 'bp', 2500 + rnd() * 4000, 1.5), env(m, 0.0008, 0.004 + rnd() * 0.006));
      sumar(y, gr, 0.4 + rnd() * 0.6, Math.floor(rnd() * Math.max(1, n - m)));
    }
    return fundido(normalizar(y));
  },
  // Subida (riser): ruido que abre + tono que sube, crescendo, corte seco al final (cae en el golpe).
  subida(p, rnd) {
    const d = p.largo || 1.4, n = muestras(d), k = p.tono || 1;
    const ruido = biquad(ruidoRosa(n, rnd), 'bp', (i) => 220 * (30 ** (i / n)), 0.9);
    const tono = barrido(n, (t) => 110 * k * 4 ** (t / d), rnd);
    const tono2 = barrido(n, (t) => 165 * k * 4 ** (t / d), rnd);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const u = i / n, e = u ** 2.4; y[i] = e * (ruido[i] * 1.2 + 0.25 * tono[i] + 0.12 * tono2[i]); }
    return fundido(normalizar(y), 0.008);
  },
  // Brillo: tres o cuatro toques de vidrio agudos escalonados (pentatónica sobre f).
  brillo(p, rnd) {
    const f = (p.f || 1320) * (p.tono || 1), grados = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2], n = muestras(1.4), y = new Float32Array(n);
    const cuantos = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < cuantos; i++) {
      const v = MATERIALES.vidrio({ f: f * grados[Math.floor(rnd() * grados.length)], largo: 0.5, brillo: 0.6 }, rnd);
      sumar(y, v, 0.5 - i * 0.08, muestras(i * (0.035 + rnd() * 0.02)));
    }
    return fundido(normalizar(y), 0.02);
  },
  // Aviso: dos notas de vidrio (quinta o tercera) separadas 80–100 ms.
  aviso(p, rnd) {
    const f = (p.f || 784) * (p.tono || 1), int = p.intervalo || 1.5, n = muestras(1.3), y = new Float32Array(n);
    sumar(y, MATERIALES.vidrio({ f, largo: 0.6 }, rnd), 0.8);
    sumar(y, MATERIALES.vidrio({ f: f * int, largo: 0.7 }, rnd), 0.7, muestras(0.08 + rnd() * 0.02));
    return fundido(normalizar(y), 0.02);
  },
};

// Envío a la sala por material: lo cercano y seco (clics, teclas) casi nada; lo que viaja o brilla, más.
export const SALA_POR_DEFECTO = { golpe: 0.22, aterrizaje: 0.18, clic: 0.1, tecla: 0.08, vidrio: 0.4, pop: 0.2, aire: 0.45, papel: 0.15, subida: 0.35, brillo: 0.5, aviso: 0.38 };

// ---------------- sala: respuesta al impulso estéreo y convolución ----------------
export function respuestaSala({ t60 = 1.1, predelay = 0.012, oscuridad = 0.6 } = {}, semilla = 7) {
  const rnd = azar(semilla), n = muestras(t60 * 1.2), canales = [];
  for (let c = 0; c < 2; c++) {
    const ir = new Float32Array(n), p0 = muestras(predelay);
    // Reflexiones tempranas: pocas, distintas por canal (decorrelación).
    for (let r = 0; r < 7; r++) { const i = p0 + muestras(0.004 + rnd() * 0.045); if (i < n) ir[i] += (0.55 - r * 0.06) * (rnd() < 0.5 ? -1 : 1); }
    // Cola: ruido con caída exponencial que se oscurece con el tiempo.
    const ruido = ruidoBlanco(n, rnd);
    let lp = 0;
    for (let i = p0; i < n; i++) {
      const t = (i - p0) / SR, corte = 0.6 * Math.exp(-t * oscuridad * 3) + 0.04;
      lp += corte * (ruido[i] - lp);
      ir[i] += lp * 0.5 * Math.exp((-6.9 * t) / t60) * Math.min(1, t / 0.02);
    }
    canales.push(ir);
  }
  let e = 0; for (const ch of canales) for (const v of ch) e += v * v;
  const g = 1 / Math.sqrt(e / 2);
  for (const ch of canales) for (let i = 0; i < ch.length; i++) ch[i] *= g * 0.35;
  return canales;
}

function fftIn(re, im, inv = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const a = i + k, b = a + h;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// Convolución por FFT de una sola pasada (piezas cortas: alcanza y sobra).
export function convolver(x, ir) {
  let n = 1; while (n < x.length + ir.length) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(x); br.set(ir);
  fftIn(ar, ai); fftIn(br, bi);
  for (let i = 0; i < n; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; }
  fftIn(ar, ai, true);
  return Float32Array.from(ar.subarray(0, x.length));
}

// ---------------- WAV float32 estéreo ----------------
export function escribirWav(ruta, L, R, fs) {
  const n = L.length, buf = Buffer.alloc(44 + n * 8);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 8, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 8, 28);
  buf.writeUInt16LE(8, 32); buf.writeUInt16LE(32, 34); buf.write('data', 36); buf.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) { buf.writeFloatLE(L[i], 44 + i * 8); buf.writeFloatLE(R[i], 48 + i * 8); }
  fs.writeFileSync(ruta, buf);
}
