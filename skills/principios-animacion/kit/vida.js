/* principios-animacion · vida.js — los 12 principios como funciones puras del tiempo.
 *
 * Todo recibe t (segundos) y devuelve números: el mismo t da siempre el mismo valor, sin estado
 * acumulado ni Math.random. Lo que necesita integrar (un seguidor con resorte) se simula una vez
 * al crearlo y después solo se muestrea.
 *
 * Cada número por defecto dice de dónde sale: [canon] Thomas & Johnston / Lasseter / Williams,
 * [plataforma] Material, Apple, Fluent, [estudio] paper con experimento, [propuesta] síntesis propia
 * que todavía no validó nadie. Ver references/numeros.md.
 *
 * Expone window.V (o module.exports en node).
 */
(function (root) {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const progreso = (t, t0, d) => (d <= 0 ? (t >= t0 ? 1 : 0) : clamp((t - t0) / d));
  const suave = (p) => { p = clamp(p); return p * p * (3 - 2 * p); };
  // Mínimo jerk (smootherstep): continuidad de 2.º y 3.er orden, lo que Lasseter pide al slow in/out.
  const minJerk = (p) => { p = clamp(p); return p * p * p * (p * (6 * p - 15) + 10); };
  const desacelera = (p) => 1 - Math.pow(1 - clamp(p), 3);   // entra rápido, se apoya despacio
  const acelera = (p) => Math.pow(clamp(p), 3);              // para salidas

  // ---------------- timing: duración según lo que se quiere decir ----------------
  // Tabla de giro de cabeza de Whitaker & Halas citada por Lasseter [canon]. Los segundos son la
  // conversión 2(N+1) cuadros a 24 fps en dos [propuesta]: sirven para elegir, no son ley.
  const INTENCION = {
    impacto: 0.085,     // 0 intercalados: golpeado por una fuerza tremenda
    golpe: 0.17,        // 1: golpeado por un ladrillo
    tic: 0.25,          // 2: tic nervioso
    esquiva: 0.33,      // 3: esquiva algo
    orden: 0.42,        // 4: orden seca
    amable: 0.5,        // 5: "vení" amistoso
    atraccion: 0.58,    // 6: ve algo que le gusta
    mirar: 0.67,        // 7: intenta ver mejor
    buscar: 0.75,       // 8: busca algo
    considerar: 0.83,   // 9: lo piensa
    estirar: 0.92,      // 10: estira un músculo dolorido
  };
  const duracion = (intencion) => {
    if (!(intencion in INTENCION)) throw new Error(`intención desconocida: ${intencion}. Opciones: ${Object.keys(INTENCION).join(', ')}`);
    return INTENCION[intencion];
  };
  // Más distancia, más tiempo [plataforma: Fluent, Material]. Crece con la raíz: el doble de
  // recorrido no pide el doble de tiempo [propuesta].
  const duracionPorDistancia = (px, base = 0.45, ref = 400) => base * Math.sqrt(Math.max(px, 1) / ref);

  // ---------------- derivadas numéricas de una función de t ----------------
  // f(t) → número o [x, y]. h chico, centrada: sirve para leer la velocidad de cualquier movimiento.
  function vel(f, t, h = 1 / 480) {
    const a = f(t - h), b = f(t + h);
    return Array.isArray(a) ? a.map((v, i) => (b[i] - v) / (2 * h)) : (b - a) / (2 * h);
  }

  // ---------------- squash & stretch ----------------
  // Estiramiento por velocidad con saturación [estudio: Garcia, Dingliana & O'Sullivan 2008]:
  // s = (vα·sm·sc + 1) / (vα·sc + 1), vα = max(|v| − umbral, 0). El área se conserva (s · 1/s = 1)
  // y el eje largo sigue a la velocidad [canon: Lasseter]. max 0.15 es un estiramiento notorio en
  // motion graphics; Garcia llegó a 0.6–0.8 en estilo cartoon fuerte.
  function estiramiento(v, { max = 0.15, tasa = 0.004, umbral = 80 } = {}) {
    const [vx, vy] = v;
    const rapidez = Math.hypot(vx, vy);
    const va = Math.max(rapidez - umbral, 0);
    const sm = 1 + max;
    const s = (va * sm * tasa + 1) / (va * tasa + 1);
    const ang = rapidez > 1e-6 ? Math.atan2(vy, vx) * 180 / Math.PI : 0;
    return { s, ang, transform: `rotate(${ang}deg) scale(${s}, ${1 / s}) rotate(${-ang}deg)` };
  }
  // Aplastamiento por contacto: en el impacto el objeto se achata y recupera con un resorte.
  // cantidad 0.12 = 12 % más ancho y 1/1.12 más bajo, área constante [propuesta].
  function aplastar(t, tImpacto, { cantidad = 0.12, zeta = 0.45, frec = 6 } = {}) {
    if (t < tImpacto) return { sx: 1, sy: 1 };
    const u = t - tImpacto;
    const k = cantidad * (1 - resorte(u, { zeta, frec }));
    const sx = 1 + k;
    return { sx, sy: 1 / sx };
  }

  // ---------------- resortes en forma cerrada ----------------
  // De 0 a 1 con velocidad inicial v0 (en unidades del recorrido por segundo) [Juckett].
  // zeta < 1 rebota; zeta 1 llega sin pasarse. frec en Hz.
  function resorte(t, { zeta = 0.8, frec = 1.8, v0 = 0 } = {}) {
    if (t <= 0) return 0;
    const w = 2 * Math.PI * frec;
    const x0 = -1;                      // se resuelve como desvío respecto del destino
    let x;
    if (zeta < 1) {
      const a = w * Math.sqrt(1 - zeta * zeta);
      x = Math.exp(-w * zeta * t) * (x0 * Math.cos(a * t) + ((v0 + w * zeta * x0) / a) * Math.sin(a * t));
    } else {
      x = (x0 + (v0 + w * x0) * t) * Math.exp(-w * t);
    }
    return 1 + x;
  }
  // Traducción entre amortiguamiento y pasada: pasada = exp(−πζ/√(1−ζ²)). ζ 0.7 ≈ 4.6 %, 0.5 ≈ 16 %.
  const pasadaDeZeta = (z) => (z >= 1 ? 0 : Math.exp(-Math.PI * z / Math.sqrt(1 - z * z)));
  const zetaDePasada = (p) => { if (p <= 0) return 1; const l = Math.log(p); return -l / Math.sqrt(Math.PI * Math.PI + l * l); };
  // Bounce de Apple (−1..1) a zeta, suponiendo ζ = 1 − bounce para bounce ≥ 0 [propuesta: verificar
  // contra la sesión de WWDC23]. Apple: 0.15 sutil, 0.3 notorio, > 0.4 exagerado en UI.
  const zetaDeBounce = (b) => (b >= 0 ? 1 - b : 1 / (1 + b));

  // Pasada al llegar, al estilo de la expresión de Dan Ebberts: el tamaño sale de la velocidad de
  // llegada, no de un número suelto [plataforma: After Effects, freq 3, decay 5].
  function pasadaAlLlegar(t, tLlegada, vLlegada, { freq = 3, decay = 5 } = {}) {
    const u = t - tLlegada;
    if (u <= 0) return 0;
    const w = 2 * Math.PI * freq;
    return vLlegada * Math.sin(u * w) / Math.exp(decay * u) / w;
  }

  // ---------------- movimiento con anticipación y llegada ----------------
  // Una acción pose a pose: se prepara hacia atrás, sale, llega y se apoya.
  //   t0: cuándo arranca la acción principal (la preparación pasa antes, así el golpe queda en el beat).
  //   anticipa: fracción del recorrido que retrocede [canon: Williams, 1–3 cuadros en contra en lo
  //             rápido; propuesta: 0.04–0.1 en motion graphics, 0 en UI].
  //   prep: segundos de preparación; pasada: fracción que se pasa al llegar (0 en UI hasta ~0.05).
  function accion(t, t0, d, desde, hasta, { anticipa = 0.06, prep = 0.16, pasada = 0, curva = desacelera } = {}) {
    const D = hasta - desde;
    const atras = desde - anticipa * D;
    if (t < t0 - prep) return desde;
    if (t < t0) return lerp(desde, atras, suave(progreso(t, t0 - prep, prep)));
    if (pasada <= 0) return lerp(atras, hasta, curva(progreso(t, t0, d)));
    // Con pasada: llega al destino con resorte calibrado para pasarse `pasada` del recorrido.
    const zeta = zetaDePasada(pasada);
    // El primer pico (t = π/ωd) cae al 85 % del tramo: la pasada es parte de la llegada, no un agregado.
    const frec = 1 / (2 * 0.85 * d * Math.sqrt(1 - zeta * zeta));
    return lerp(atras, hasta, resorte(t - t0, { zeta, frec }));
  }
  // Lo mismo para [x, y]: misma pose, misma preparación, en las dos coordenadas.
  const accion2 = (t, t0, d, a, b, o) => [accion(t, t0, d, a[0], b[0], o), accion(t, t0, d, a[1], b[1], o)];

  // ---------------- arcos: trayectoria separada del timing ----------------
  // [canon: Lasseter] Si el mismo spline maneja camino y tiempo, cuanto más rápido, más plano el arco.
  // camino: Bézier cúbica [[x0,y0],[c1],[c2],[x1,y1]]. Devuelve f(p) que recorre el camino por
  // longitud de arco, así la curva de tiempo que apliques a p es la que se ve.
  function camino(pts) {
    const [a, b, c, d] = pts;
    const B = (u) => {
      const m = 1 - u;
      return [m * m * m * a[0] + 3 * m * m * u * b[0] + 3 * m * u * u * c[0] + u * u * u * d[0],
              m * m * m * a[1] + 3 * m * m * u * b[1] + 3 * m * u * u * c[1] + u * u * u * d[1]];
    };
    const N = 200, us = [0], ls = [0];
    let prev = B(0), L = 0;
    for (let i = 1; i <= N; i++) {
      const u = i / N, p = B(u);
      L += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      us.push(u); ls.push(L); prev = p;
    }
    const f = (p) => {
      const objetivo = clamp(p) * L;
      let lo = 0, hi = N;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ls[m] < objetivo) lo = m; else hi = m; }
      const seg = ls[hi] - ls[lo] || 1;
      return B(lerp(us[lo], us[hi], (objetivo - ls[lo]) / seg));
    };
    f.largo = L;
    return f;
  }
  // Arco simple entre dos puntos: la comba es la fracción de la distancia que se levanta (0.15–0.3).
  function arco(a, b, comba = 0.2) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1;
    const nx = dy / L, ny = -dx / L;    // normal: hacia arriba si va de izquierda a derecha
    const h = comba * L * 4 / 3;        // la Bézier llega a 3/4 de la altura de sus controles
    return camino([a, [a[0] + dx / 3 + nx * h, a[1] + dy / 3 + ny * h],
                      [a[0] + 2 * dx / 3 + nx * h, a[1] + 2 * dy / 3 + ny * h], b]);
  }

  // ---------------- peso: caída y rebote balístico ----------------
  // Cae desde `altura` px con gravedad g (px/s²) y rebota con restitución e. Devuelve la altura
  // sobre el piso (0 = apoyado) y si está en contacto. Mismo g para todo lo de una escena: el peso
  // se lee en la coherencia [estudio: los juicios de masa son heurísticos, no hay fórmula].
  function caida(t, { altura = 400, g = 3200, e = 0.45, rebotes = 4 } = {}) {
    if (t <= 0) return { y: altura, contacto: false, v: 0 };
    let tc = Math.sqrt(2 * altura / g);
    if (t < tc) return { y: altura - 0.5 * g * t * t, contacto: false, v: -g * t };
    let v = g * tc * e, base = tc;
    for (let i = 0; i < rebotes; i++) {
      const vuelo = 2 * v / g;
      if (t < base + vuelo) { const u = t - base; return { y: v * u - 0.5 * g * u * u, contacto: u < 1 / 60, v: v - g * u }; }
      base += vuelo; v *= e;
    }
    return { y: 0, contacto: true, v: 0 };
  }

  // ---------------- follow-through y overlap ----------------
  // La parte suelta repite al líder con retraso [canon: Lasseter, 1–2 cuadros en lo liviano].
  // retraso en segundos: 0.04–0.08 para algo liviano a 24–30 fps.
  const seguir = (f, t, retraso = 0.05) => f(t - retraso);
  // Escalonado que se apaga: el ítem i espera i·paso y se mueve con un poco menos de energía.
  // El stagger no mejora el seguimiento [estudio: Chevalier 2014]: usalo para mostrar jerarquía u orden.
  const escalon = (t, t0, i, paso = 0.06) => t - (t0 + i * paso);

  // Seguidor de segundo orden [t3ssel8r]: y + k1·y' + k2·y'' = x + k3·x'.
  // f: frecuencia (Hz), zeta: amortiguamiento, r: respuesta inicial (r < 0 anticipa, r > 1 se pasa).
  // Se simula UNA vez con paso fijo sobre [0, hasta] y se devuelve un muestreador puro.
  function seguidor(objetivo, { f = 2, zeta = 0.5, r = 0, hasta = 30, dt = 1 / 480 } = {}) {
    const k1 = zeta / (Math.PI * f), k2 = 1 / ((2 * Math.PI * f) ** 2), k3 = r * zeta / (2 * Math.PI * f);
    const k2e = Math.max(k2, dt * dt / 2 + dt * k1 / 2, dt * k1);
    const n = Math.ceil(hasta / dt) + 1;
    const x0 = objetivo(0), dim = Array.isArray(x0) ? x0.length : 0;
    const comp = dim || 1;
    const ys = new Float64Array(n * comp);
    let y = dim ? x0.slice() : [x0], yd = new Array(comp).fill(0), xp = y.slice();
    for (let i = 0; i < n; i++) {
      const xv = objetivo(i * dt), x = dim ? xv : [xv];
      for (let c = 0; c < comp; c++) {
        const xd = (x[c] - xp[c]) / dt;
        y[c] += dt * yd[c];
        yd[c] += dt * (x[c] + k3 * xd - y[c] - k1 * yd[c]) / k2e;
        ys[i * comp + c] = y[c];
      }
      xp = x.slice();
    }
    return (t) => {
      const u = clamp(t / dt, 0, n - 1), i = Math.floor(u), j = Math.min(n - 1, i + 1), p = u - i;
      if (!dim) return lerp(ys[i], ys[j], p);
      const out = [];
      for (let c = 0; c < comp; c++) out.push(lerp(ys[i * comp + c], ys[j * comp + c], p));
      return out;
    };
  }

  // ---------------- exageración: el filtro de caricatura ----------------
  // [estudio: Wang, Drucker, Agrawala & Cohen 2006] x*(t) = x(t) − k·σ²·(G_σ * x'')(t).
  // Los lóbulos negativos del filtro producen anticipación antes del movimiento y pasada después,
  // proporcionales a la aceleración. σ ≈ un cuarto de la duración del movimiento. Medido en un
  // movimiento de 0,6 s con σ 0,15: k 0,3 anticipa y se pasa ~5 % del recorrido, k 1 ~18 % (caricatura).
  // Devuelve una función pura nueva.
  function caricatura(f, { sigma = 0.12, k = 0.3 } = {}) {
    const pasos = 12, h = sigma / 4;
    const pesos = [];
    let suma = 0;
    for (let i = -pasos; i <= pasos; i++) { const w = Math.exp(-(((i * h) / sigma) ** 2)); pesos.push(w); suma += w; }
    const acc = (t) => {
      const a = f(t - h), b = f(t), c = f(t + h);
      return Array.isArray(b) ? b.map((v, i) => (a[i] - 2 * v + c[i]) / (h * h)) : (a - 2 * b + c) / (h * h);
    };
    return (t) => {
      const x = f(t);
      let s = Array.isArray(x) ? x.map(() => 0) : 0;
      for (let i = -pasos; i <= pasos; i++) {
        const w = pesos[i + pasos] / suma, a = acc(t - i * h);
        if (Array.isArray(x)) s = s.map((v, j) => v + w * a[j]); else s += w * a;
      }
      return Array.isArray(x) ? x.map((v, j) => v - k * sigma * sigma * s[j]) : x - k * sigma * sigma * s;
    };
  }

  // ---------------- acción secundaria ----------------
  // Una reacción chica y posterior a la acción principal: entra cuando la principal ya se apoya
  // (en el medio pasa desapercibida [canon: Lasseter]). Devuelve 0→1 con amplitud menor.
  function secundaria(t, tPrincipalLlega, { demora = 0.06, d = 0.35, amplitud = 0.3 } = {}) {
    return amplitud * desacelera(progreso(t, tPrincipalLlega + demora, d));
  }

  // ---------------- aplicar ----------------
  // { x, y, r, s, sx, sy, o, estira: {s, ang}, origen } → transform. El estiramiento va en el
  // marco de la velocidad para que el eje largo siga al movimiento.
  function aplicar(el, o) {
    if (!el) return;
    const s = o.s ?? 1;
    let tf = `translate(${o.x || 0}px, ${o.y || 0}px) rotate(${o.r || 0}deg) scale(${o.sx ?? s}, ${o.sy ?? s})`;
    if (o.estira) tf += ` rotate(${o.estira.ang}deg) scale(${o.estira.s}, ${1 / o.estira.s}) rotate(${-o.estira.ang}deg)`;
    el.style.transform = tf;
    if (o.origen) el.style.transformOrigin = o.origen;
    if (o.o !== undefined) el.style.opacity = String(clamp(o.o));
  }

  const V = { clamp, lerp, progreso, suave, minJerk, desacelera, acelera, INTENCION, duracion, duracionPorDistancia,
              vel, estiramiento, aplastar, resorte, pasadaDeZeta, zetaDePasada, zetaDeBounce, pasadaAlLlegar,
              accion, accion2, camino, arco, caida, seguir, escalon, seguidor, caricatura, secundaria, aplicar };
  if (typeof module !== 'undefined' && module.exports) module.exports = V;
  else root.V = V;
})(typeof window !== 'undefined' ? window : globalThis);
