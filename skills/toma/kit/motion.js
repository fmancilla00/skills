/* toma · motion.js — movimiento como funciones puras del tiempo.
 *
 * Números entran, números salen: nada toca el DOM salvo M.set(). Sin estado y sin Math.random,
 * así __toma.seek(t) da siempre el mismo frame. Las curvas tienen nombre de rol, no de fórmula:
 * elegís qué hace el elemento (entra, sale, acompaña) y la curva viene con eso.
 *
 * Expone window.M (o module.exports en node, para tests).
 */
(function (root) {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const progreso = (t, t0, dur) => (dur <= 0 ? (t >= t0 ? 1 : 0) : clamp((t - t0) / dur));

  // Cubic-bezier como CSS: resuelve x(u) = p por Newton con respaldo de bisección.
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (u) => ((ax * u + bx) * u + cx) * u;
    const sy = (u) => ((ay * u + by) * u + cy) * u;
    const dx = (u) => (3 * ax * u + 2 * bx) * u + cx;
    return function (p) {
      if (p <= 0) return 0;
      if (p >= 1) return 1;
      let u = p;
      for (let i = 0; i < 8; i++) {
        const e = sx(u) - p, d = dx(u);
        if (Math.abs(e) < 1e-6) return sy(u);
        if (Math.abs(d) < 1e-6) break;
        u -= e / d;
      }
      let lo = 0, hi = 1;
      u = p;
      for (let i = 0; i < 30; i++) {
        const x = sx(u);
        if (Math.abs(x - p) < 1e-6) break;
        if (x < p) lo = u; else hi = u;
        u = (lo + hi) / 2;
      }
      return sy(u);
    };
  }

  // Curvas por rol. Entradas con desaceleración larga; salidas aceleradas y más cortas.
  const curva = {
    entrada: bezier(0.16, 1, 0.3, 1),      // protagonista que llega
    apoyo: bezier(0.25, 0.9, 0.35, 1),     // lo que acompaña, un poco menos dramático
    salida: bezier(0.6, 0, 0.9, 0.4),      // se va acelerando
    cambio: bezier(0.7, 0, 0.25, 1),       // de un estado a otro (cámara, reflow)
    ui: bezier(0.05, 0.7, 0.1, 1),         // microinteracciones, < 300 ms
    suave: (p) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(p)), // fondos ambientales
    lineal: (p) => clamp(p),               // solo progreso, rotación continua, contadores
  };

  // Duraciones de referencia en segundos, por rol. La salida es ~45 % de la entrada.
  const dur = { entrada: 0.75, apoyo: 0.5, salida: 0.34, cambio: 0.7, ui: 0.24 };

  // Resorte normalizado 0 → 1. zeta 0.7–0.85 rebote sutil, 1 sin rebote. frec en Hz.
  function resorte(t, { zeta = 0.8, frec = 1.8 } = {}) {
    if (t <= 0) return 0;
    const w = 2 * Math.PI * frec;
    if (zeta >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
    const wd = w * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + (zeta * w / wd) * Math.sin(wd * t));
  }

  // Valor de un tramo: de `desde` a `hasta` entre t0 y t0+d con una curva.
  function tramo(t, t0, d, desde, hasta, c = curva.entrada) {
    return lerp(desde, hasta, c(progreso(t, t0, d)));
  }

  // Claves [[t, valor, curva?], ...]: la curva de cada clave gobierna el tramo que termina en ella.
  // Los valores pueden ser números o arrays de números.
  function claves(t, ks) {
    if (t <= ks[0][0]) return ks[0][1];
    for (let i = 1; i < ks.length; i++) {
      const [t1, v1, c] = ks[i];
      if (t <= t1) {
        const [t0, v0] = ks[i - 1];
        const p = (c || curva.cambio)(progreso(t, t0, t1 - t0));
        return Array.isArray(v0) ? v0.map((a, j) => lerp(a, v1[j], p)) : lerp(v0, v1, p);
      }
    }
    return ks[ks.length - 1][1];
  }

  // Tiempo local del ítem i en un stagger. paso en s (palabras 0.06–0.12, listas 0.04–0.08).
  const escalon = (t, t0, i, paso = 0.08) => t - (t0 + i * paso);

  // Escala perceptual: interpola en log para que crecer no parezca frenarse.
  const escalaLog = (a, b, p) => Math.exp(lerp(Math.log(a), Math.log(b), p));

  // Trayectoria en arco entre dos puntos (lo que tiene masa no viaja en línea recta).
  function arco(p, [x0, y0], [x1, y1], altura) {
    const x = lerp(x0, x1, p), y = lerp(y0, y1, p) - altura * 4 * p * (1 - p);
    return [x, y];
  }

  // Temblor determinista que decae: para impactos. Amplitud en px, dura `d` s.
  function temblor(t, t0, amp = 8, d = 0.35, semilla = 1) {
    const u = t - t0;
    if (u < 0 || u > d) return [0, 0];
    const k = Math.exp(-6 * u / d);
    return [amp * k * Math.sin(u * 61 + semilla), amp * k * Math.sin(u * 47 + semilla * 2.3)];
  }

  // Aleatorio con semilla (mulberry32). Usalo en vez de Math.random.
  function azar(semilla) {
    let a = semilla >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let r = Math.imul(a ^ (a >>> 15), 1 | a);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Cámara: claves de [x, y, zoom]; devuelve el transform para el contenedor del mundo.
  function camara(t, ks, [w, h]) {
    const [x, y, z] = claves(t, ks);
    return `translate(${w / 2}px, ${h / 2}px) scale(${z}) translate(${-x}px, ${-y}px)`;
  }

  // Aplica transform y opacidad. o: { x, y, s, sx, sy, r, o, origen }.
  function set(el, o) {
    if (!el) return;
    const s = o.s ?? 1;
    const tf = `translate(${o.x || 0}px, ${o.y || 0}px) rotate(${o.r || 0}deg) scale(${o.sx ?? s}, ${o.sy ?? s})`;
    el.style.transform = tf;
    if (o.origen) el.style.transformOrigin = o.origen;
    if (o.o !== undefined) el.style.opacity = String(clamp(o.o));
  }

  const M = { clamp, lerp, progreso, bezier, curva, dur, resorte, tramo, claves, escalon, escalaLog,
              arco, temblor, azar, camara, set };
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
  else root.M = M;
})(typeof window !== 'undefined' ? window : globalThis);
