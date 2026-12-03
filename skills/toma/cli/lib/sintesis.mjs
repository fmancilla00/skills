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

// Envolvente con sostén (segundos): sube en a, cae a s en d, se sostiene y suelta en r al final.
export function adsr(n, a, d, s, r) {
  const e = new Float32Array(n), nr = Math.round(r * SR), ia = Math.max(1, Math.round(a * SR)), id = Math.max(1, Math.round(d * SR));
  for (let i = 0; i < n; i++) {
    let v = i < ia ? i / ia : i < ia + id ? 1 - (1 - s) * ((i - ia) / id) : s;
    if (i > n - nr) v *= (n - i) / nr;
    e[i] = v;
  }
  return e;
}
// Oscilador con forma: 'seno', o 'cuadrada' y 'sierra' suavizadas con tanh (sin aliasing áspero en agudos).
function oscilador(n, fDeT, forma = 'seno', dureza = 3) {
  const y = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (2 * Math.PI * fDeT(i / SR)) / SR;
    const s = Math.sin(ph);
    y[i] = forma === 'cuadrada' ? Math.tanh(s * dureza) / Math.tanh(dureza)
      : forma === 'sierra' ? Math.tanh((s + 0.5 * Math.sin(2 * ph) + 0.33 * Math.sin(3 * ph)) * dureza * 0.5) : s;
  }
  return y;
}
// Formantes de vocales para voces y multitudes: [F1, F2, F3] en Hz.
const VOCALES = { a: [750, 1250, 2600], o: [500, 900, 2500], u: [350, 750, 2400], e: [520, 1800, 2550] };
function formantes(x, vocal = 'a', mezcla = [1, 0.6, 0.25]) {
  const [f1, f2, f3] = VOCALES[vocal] || VOCALES.a, y = new Float32Array(x.length);
  [[f1, 6], [f2, 8], [f3, 10]].forEach(([f, q], k) => sumar(y, biquad(x, 'bp', f, q), mezcla[k]));
  return y;
}
// Granos: llama a grano(rnd) muchas veces repartidas en n muestras, con densidad por segundo y forma de nube.
function nube(n, densidad, grano, rnd, formaDeT = () => 1) {
  const y = new Float32Array(n), total = Math.max(1, Math.round((densidad * n) / SR));
  for (let g = 0; g < total; g++) {
    const i0 = Math.floor(rnd() * n), peso = formaDeT(i0 / n);
    if (peso <= 0.001) continue;
    sumar(y, grano(rnd), peso * (0.5 + rnd() * 0.5), i0);
  }
  return y;
}
// Una nota de un timbre: la usan motivo, moneda y quien necesite afinación.
function nota(f, timbre, largo, rnd) {
  const n = muestras(largo);
  if (timbre === 'madera') {      // marimba: barra con parciales 1 : 3,93 : 9,2 y golpe de maza
    const y = modal(n, [[f, 1, 0.45 * largo], [f * 3.93, 0.32, 0.1 * largo], [f * 9.2, 0.1, 0.035 * largo]], rnd);
    return sumar(y, por(biquad(ruidoBlanco(n, rnd), 'bp', f * 2, 1.5), env(n, 0.0002, 0.004)), 0.3);
  }
  if (timbre === 'pulso') {       // consola de 8 bits, redondeada
    return biquad(por(oscilador(n, () => f, 'cuadrada', 2.5), env(n, 0.002, 0.3 * largo)), 'lp', 5200, 0.7);
  }
  if (timbre === 'cuerda') {      // pulsada (Karplus-Strong)
    const p = Math.max(2, Math.round(SR / f)), buf = ruidoBlanco(p, rnd), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const j = i % p, v = buf[j]; y[i] = v; buf[j] = 0.996 * 0.5 * (v + buf[(j + 1) % p]); }
    return por(y, env(n, 0.001, largo * 0.6));
  }
  return MATERIALES.vidrio({ f, largo: largo / 1.2, brillo: 0.6 }, rnd);   // vidrio
}
// Patrón de tiempos: "X..xX..x" (X acento, x golpe, . silencio) a un bpm, con 4 golpes por pulso.
export function patronATiempos(patron, bpm = 120, porPulso = 4) {
  const paso = 60 / bpm / porPulso, out = [];
  [...patron].forEach((c, i) => { if (c === 'X' || c === 'x') out.push({ t: i * paso, acento: c === 'X' }); });
  return out;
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
  // ---------- fútbol y juego ----------
  // Silbato de árbitro (con bolita): tono agudo con trino rápido y aire. patron: corto | largo | doble | final.
  silbato(p, rnd) {
    const PATRONES = { corto: [[0, 0.22]], largo: [[0, 0.9]], doble: [[0, 0.16], [0.24, 0.5]], final: [[0, 0.45], [0.6, 0.45], [1.2, 1.1]] };
    const toques = PATRONES[p.patron] || (p.largo ? [[0, p.largo]] : PATRONES.corto);
    const fin = toques.reduce((m, [a, d]) => Math.max(m, a + d), 0), y = new Float32Array(muestras(fin + 0.1));
    const f0 = 2950 * (p.tono || 1) * varia(rnd, 0.02), trino = 44 * varia(rnd, 0.12);
    for (const [desde, d] of toques) {
      const n = muestras(d);
      const fm = (t) => f0 * (1 + 0.03 * Math.sin(2 * Math.PI * trino * t)) * (1 + 0.015 * Math.min(1, t / 0.05));
      const tono = oscilador(n, fm);
      const arm = oscilador(n, (t) => 2 * fm(t));
      const am = new Float32Array(n); for (let i = 0; i < n; i++) am[i] = 0.72 + 0.28 * Math.sin((2 * Math.PI * trino * i) / SR + 1);
      const aire = biquad(ruidoBlanco(n, rnd), 'bp', f0, 2.5);
      const pit = sumar(sumar(por(tono, am), arm, 0.1), aire, 0.18);
      sumar(y, por(pit, adsr(n, 0.012, 0.04, 0.85, 0.05)), 1, muestras(desde));
    }
    return fundido(normalizar(y));
  },
  // La pelota contra algo. golpe: pie (patada) | pique (contra el piso) | cabeza | palo (el poste que vibra).
  pelota(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.06), golpe = p.golpe || 'pie', n = muestras(golpe === 'palo' ? 1.4 : 0.35);
    const cuero = (f, q, d) => por(biquad(ruidoBlanco(n, rnd), 'bp', f * k, q), env(n, 0.0003, d));
    let y;
    if (golpe === 'pique') y = sumar(modal(n, [[150 * k, 0.8, 0.045], [340 * k, 0.3, 0.02]], rnd), cuero(1500, 1.2, 0.008), 0.5);
    else if (golpe === 'cabeza') y = sumar(modal(n, [[95 * k, 1, 0.06], [210 * k, 0.35, 0.03]], rnd), biquad(cuero(700, 0.8, 0.02), 'lp', 900), 0.6);
    else {
      y = sumar(saturar(modal(n, [[105 * k, 1, 0.07], [250 * k, 0.45, 0.03]], rnd), 1.4), cuero(1200, 1, 0.014), 0.8);
      if (golpe === 'palo') sumar(y, modal(n, [[620 * k, 1, 0.9], [1585 * k, 0.6, 0.5], [2830 * k, 0.4, 0.3], [4210 * k, 0.22, 0.18]], rnd), 0.55);
    }
    return fundido(normalizar(y));
  },
  // La red del arco: un siseo que se abre y el tejido que tiembla un rato.
  red(p, rnd) {
    const d = p.largo || 0.8, n = muestras(d);
    const siseo = por(biquad(ruidoRosa(n, rnd), 'bp', 2400, 0.8), env(n, 0.004, 0.12));
    const tiembla = nube(n, 90, (r) => { const m = muestras(0.006); return por(biquad(ruidoBlanco(m, r), 'bp', 3000 + r() * 2500, 2), env(m, 0.0004, 0.002)); }, rnd, (u) => Math.exp(-u * 4));
    const cuerpo = por(biquad(ruidoRosa(n, rnd), 'lp', 300, 0.7), env(n, 0.003, 0.08));
    return fundido(normalizar(sumar(sumar(siseo, tiembla, 0.7), cuerpo, 0.4)), 0.03);
  },
  // Bombo de hinchada: parche grave con caída de tono y el chasquido de la maza. apagado: true lo acorta.
  bombo(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.03), cola = p.apagado ? 0.12 : 0.38, n = muestras(cola * 2.2);
    const parche = saturar(por(oscilador(n, (t) => 52 * k + 38 * k * Math.exp(-t / 0.04)), env(n, 0.001, cola)), 1.6);
    const maza = por(biquad(ruidoRosa(n, rnd), 'lp', 900, 0.8), env(n, 0.0005, 0.018));
    const casco = modal(n, [[180 * k, 0.25, 0.05], [410 * k, 0.12, 0.03]], rnd);
    return fundido(normalizar(sumar(sumar(parche, maza, 0.5), casco, 1)));
  },
  // Caja (redoblante): un golpe con bordona. Para patrones, usá "ritmo" en el evento.
  caja(p, rnd) {
    const k = (p.tono || 1) * varia(rnd, 0.05), n = muestras(0.3);
    const parche = modal(n, [[190 * k, 0.8, 0.05], [330 * k, 0.45, 0.03]], rnd);
    const bordona = por(biquad(ruidoBlanco(n, rnd), 'hp', 1800, 0.7), env(n, 0.0005, 0.09 * (p.largo || 1)));
    return fundido(normalizar(sumar(parche, bordona, 1.1 * (p.brillo ?? 1))));
  },
  // Redoble que crece y se acelera hasta un remate: el clásico "y el ganador es…". remate: false lo deja abierto.
  redoble(p, rnd) {
    const d = p.largo || 1.4, y = new Float32Array(muestras(d + 0.4));
    let t = 0;
    while (t < d) {
      const u = t / d;
      sumar(y, MATERIALES.caja({ tono: p.tono, largo: 0.5 }, rnd), (0.15 + 0.85 * u ** 1.6) * varia(rnd, 0.15), muestras(t));
      t += 1 / (13 + 11 * u) * varia(rnd, 0.08);
    }
    if (p.remate !== false) {
      sumar(y, MATERIALES.caja({ tono: p.tono, largo: 1.3, brillo: 1.2 }, rnd), 1.5, muestras(d));
      sumar(y, MATERIALES.bombo({ tono: p.tono, apagado: true }, rnd), 1.2, muestras(d));
    }
    return fundido(normalizar(y), 0.02);
  },
  // Hinchada: una multitud hecha de voces con formantes. animo: murmullo | aliento | ovacion | gol | uh.
  hinchada(p, rnd) {
    const animo = p.animo || 'murmullo';
    const LARGO = { murmullo: 3, aliento: 4, ovacion: 3, gol: 4.5, uh: 1.8 };
    const d = p.largo || LARGO[animo] || 3, n = muestras(d), k = p.tono || 1;
    const vocal = { murmullo: 'e', aliento: 'o', ovacion: 'a', gol: 'o', uh: 'u' }[animo] || 'a';
    // Forma de la intensidad en el tiempo (u de 0 a 1).
    const pulso = (u) => 0.65 + 0.35 * Math.max(0, Math.sin(2 * Math.PI * u * d * ((p.bpm || 132) / 60))) ** 2;
    const forma = {
      murmullo: (u) => Math.min(1, u / 0.12, (1 - u) / 0.15) * 0.55,
      aliento: (u) => Math.min(1, u / 0.1, (1 - u) / 0.15) * pulso(u),
      ovacion: (u) => (u < 0.18 ? (u / 0.18) ** 1.5 : Math.exp(-(u - 0.18) * 2.2)),
      gol: (u) => (u < 0.06 ? (u / 0.06) ** 2 : u < 0.45 ? 1 : Math.exp(-(u - 0.45) * 4)),
      uh: (u) => (u < 0.15 ? u / 0.15 : Math.exp(-(u - 0.15) * 3)),
    }[animo] || ((u) => 1);
    // Rumor de fondo: ruido rosa por formantes.
    const rumor = formantes(ruidoRosa(n, rnd), vocal);
    // Voces sueltas: granos afinados de 0,3 a 1,2 s, más agudos cuando la cosa explota.
    const agudo = animo === 'gol' || animo === 'ovacion' ? 1.5 : 1;
    const voces = nube(n, animo === 'murmullo' ? 28 : 60, (r) => {
      const dv = 0.3 + r() * 0.9, m = muestras(dv), f = (130 + r() * 180) * agudo * k, cae = animo === 'uh' ? 0.75 : 1;
      const v = oscilador(m, (t) => f * (1 + 0.02 * Math.sin(2 * Math.PI * 5.5 * t)) * (1 - (1 - cae) * (t / dv)), 'sierra');
      return por(formantes(v, vocal, [1, 0.5, 0.15]), adsr(m, 0.05, 0.1, 0.8, 0.2));
    }, rnd, forma);
    const y = sumar(rumor, voces, 0.35);
    for (let i = 0; i < n; i++) y[i] *= forma(i / n);
    return fundido(normalizar(biquad(biquad(y, 'hp', 120), 'lp', animo === 'murmullo' ? 3500 : 6500)), 0.05);
  },
  // Aplauso: palmas sueltas o una tribuna. densidad = palmas por segundo (6 pocos, 40 muchos).
  aplauso(p, rnd) {
    const d = p.largo || 2, n = muestras(d), dens = p.densidad || 40;
    const palma = (r) => { const m = muestras(0.03); return por(biquad(ruidoBlanco(m, r), 'bp', 900 + r() * 1800, 1.3), env(m, 0.0004, 0.006 + r() * 0.006)); };
    const forma = (u) => Math.min(1, u / 0.12) * (u > 0.6 ? Math.max(0, 1 - (u - 0.6) / 0.4) : 1);
    return fundido(normalizar(nube(n, dens, palma, rnd, forma)), 0.05);
  },
  // Moneda o ficha que se cobra: dos notas que suben (una cuarta). timbre: pulso | vidrio | madera.
  moneda(p, rnd) {
    const f = (p.f || 988) * (p.tono || 1), y = new Float32Array(muestras(0.6)), timbre = p.timbre || 'pulso';
    sumar(y, nota(f, timbre, 0.09, rnd), 0.7);
    sumar(y, nota(f * (p.intervalo || 4 / 3), timbre, 0.45, rnd), 0.9, muestras(0.07));
    return fundido(normalizar(y), 0.02);
  },
  // Salto de dibujito: un tono que barre (sube por defecto; con desde > hasta, cae). Para personajes que saltan.
  salto(p, rnd) {
    const d = p.largo || 0.18, n = muestras(d + 0.05), f0 = (p.desde || 280) * (p.tono || 1) * varia(rnd, 0.05), f1 = (p.hasta || 820) * (p.tono || 1);
    const y = oscilador(n, (t) => (f0 * (f1 / f0) ** Math.min(1, t / d)) * (1 + 0.01 * Math.sin(2 * Math.PI * 18 * t)));
    return fundido(normalizar(biquad(por(y, env(n, 0.004, d * 0.7)), 'lp', 4000)), 0.01);
  },
  // Motivo: una frase corta de notas, la base de una firma sonora. notas en semitonos sobre f; paso en s.
  // timbre: vidrio | madera | pulso | cuerda. acorde: true las toca juntas.
  motivo(p, rnd) {
    const f = (p.f || 523.25) * (p.tono || 1), notas = p.notas || [0, 4, 7, 12], paso = p.acorde ? 0 : (p.paso || 0.11);
    const largo = p.largo || 0.6, timbre = p.timbre || 'madera';
    const y = new Float32Array(muestras(paso * notas.length + largo + 0.2));
    notas.forEach((st, i) => sumar(y, nota(f * 2 ** (st / 12), timbre, i === notas.length - 1 ? largo * 1.6 : largo, rnd), 1 - i * 0.05, muestras(i * paso)));
    return fundido(normalizar(y), 0.03);
  },
};

// Variantes que la paleta toca una por una, para escuchar qué abarca cada material.
export const VARIANTES = {
  silbato: [{ patron: 'corto' }, { patron: 'doble' }, { patron: 'final' }],
  pelota: [{ golpe: 'pie' }, { golpe: 'pique' }, { golpe: 'cabeza' }, { golpe: 'palo' }],
  bombo: [{}, { apagado: true }],
  hinchada: [{ animo: 'murmullo' }, { animo: 'aliento' }, { animo: 'ovacion' }, { animo: 'gol' }, { animo: 'uh' }],
  aplauso: [{ densidad: 6 }, { densidad: 40 }],
  moneda: [{ timbre: 'pulso' }, { timbre: 'madera' }],
  salto: [{}, { desde: 700, hasta: 220 }],
  motivo: [{ timbre: 'madera' }, { timbre: 'vidrio' }, { timbre: 'pulso' }, { timbre: 'cuerda' }],
};

// Envío a la sala por material: lo cercano y seco (clics, teclas) casi nada; lo que viaja o brilla, más.
export const SALA_POR_DEFECTO = { golpe: 0.22, aterrizaje: 0.18, clic: 0.1, tecla: 0.08, vidrio: 0.4, pop: 0.2, aire: 0.45, papel: 0.15, subida: 0.35, brillo: 0.5, aviso: 0.38,
  silbato: 0.45, pelota: 0.2, red: 0.25, bombo: 0.3, caja: 0.25, redoble: 0.3, hinchada: 0.6, aplauso: 0.5, moneda: 0.3, salto: 0.15, motivo: 0.45 };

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
