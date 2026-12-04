// Los principios medidos sobre trayectorias muestreadas. Funciones puras: entra el muestreo,
// salen chequeos { titulo, estado, valor, hallazgos, consejo, fuente }.
//
// Cada umbral dice de dónde sale: canon (Thomas & Johnston, Lasseter, Williams), plataforma
// (Material, Apple, Fluent, Kowalski), estudio (paper con experimento) o propuesta (síntesis sin
// validación perceptual: ajustala si las evals o tu ojo dicen otra cosa).

export const U = {
  pasoPx: 0.3,             // desplazamiento por cuadro que cuenta como movimiento
  huecoCuadros: 2,         // cuadros quietos que no cortan un movimiento
  mecanicoCV: 0.12,        // CV de la rapidez interior por debajo = velocidad constante [propuesta; Dragicevic 2011: lo constante se ve mecánico]
  frenoSeco: 0.5,          // rapidez del último cuadro / máxima [propuesta; canon: "nada se detiene de golpe"]
  saltoVel: 0.45,          // cambio de rapidez en un cuadro / máxima: quiebre de curva [propuesta]
  pasadaUI: 0.05,          // [plataforma: Apple bounce > 0.4 ≈ 10 % ya es exagerado; Material ζ 0.9 ≈ 0.2 %]
  pasadaMotion: 0.15,      // [propuesta: un momento héroe; Garcia 2008 llegó a 60–80 % en cartoon]
  pasadaMinima: 0.02,      // menos que esto no se lee como pasada
  anticipaMin: 0.02,       // fracción del recorrido que tiene que retroceder para contar [propuesta]
  rectaDesvio: 0.02,       // desvío máximo / cuerda por debajo = recta [propuesta]
  grande: 0.18,            // movimiento "grande": fracción del ancho del cuadro
  areaError: 0.1,          // squash que no conserva el área [canon: Lasseter, volumen constante]
  anisotropia: 0.03,       // sx/sy distinto de 1 en más de esto = hay squash o stretch
  escalaMinEntrada: 0.5,   // entrar desde menos que esto es "desde cero" [plataforma: Kowalski, desde 0.9–0.95]
  duracionUI: 0.4,         // [plataforma: Material, más de 400 ms se siente lento]
  mismaCurva: 0.7,         // fracción de movimientos con la misma huella = curva única [propuesta]
  durCV: 0.08,             // duraciones iguales pese a distancias distintas [plataforma: Fluent, Material]
  dominantes: 3,           // objetos moviéndose fuerte a la vez [canon: Lasseter, una idea por vez]
  fuerte: 0.25,            // energía de movimiento ≥ 25 % de la del más movido = compite por la mirada [propuesta]
  fraccionTumulto: 0.3,
};

const media = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const desvio = (a) => { const m = media(a); return Math.sqrt(media(a.map((x) => (x - m) ** 2))); };
const mediana = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const pct = (x) => `${Math.round(x * 100)} %`;
const seg = (x) => `${x.toFixed(2)} s`;

// Tabla de intención (ver vida.js / references/numeros.md): duración → lectura.
const INTENCION = [[0.085, 'impacto'], [0.17, 'golpe'], [0.25, 'tic nervioso'], [0.33, 'esquiva'], [0.42, 'orden seca'],
  [0.5, 'llamado amable'], [0.58, 'algo atractivo'], [0.67, 'mirar mejor'], [0.75, 'busca'], [0.83, 'considera'], [0.92, 'estira']];
const lectura = (d) => (d > 1.1 ? 'lento, ambiental' : INTENCION.reduce((m, x) => (Math.abs(x[0] - d) < Math.abs(m[0] - d) ? x : m))[1]);

function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const p = (x - xs[i - 1]) / ((xs[i] - xs[i - 1]) || 1); return ys[i - 1] + (ys[i] - ys[i - 1]) * p; }
  return ys[ys.length - 1];
}

// ---------------- segmentación ----------------
export function movimientos(datos) {
  const { muestras, nombres, fps, ancho: W, alto: H } = datos;
  const n = muestras.length;
  const fuera = (e) => e.cx + e.w / 2 < 0 || e.cy + e.h / 2 < 0 || e.cx - e.w / 2 > W || e.cy - e.h / 2 > H;
  const todos = [];
  nombres.forEach((nombre, j) => {
    const S = muestras.map((m) => m.els[j]);
    const act = [];
    for (let i = 0; i < n - 1; i++) {
      const a = S[i], b = S[i + 1];
      act.push(Math.hypot(b.cx - a.cx, b.cy - a.cy) > U.pasoPx || Math.abs(b.sx - a.sx) > 0.002 || Math.abs(b.sy - a.sy) > 0.002 ||
               Math.abs(b.rot - a.rot) > 0.15 || Math.abs(b.o - a.o) > 0.004);
    }
    // Tramos activos; huecos cortos no cortan (una pausa de 1–2 cuadros es parte del mismo gesto).
    const tramos = [];
    for (let i = 0; i < act.length; i++) {
      if (!act[i]) continue;
      const ult = tramos[tramos.length - 1];
      if (ult && i - ult[1] <= U.huecoCuadros) ult[1] = i + 1; else tramos.push([i, i + 1]);
    }
    for (let [i0, i1] of tramos) {
      // Un elemento oculto (display:none, o su plano) mide una caja en 0,0: el movimiento empieza en la primera muestra
      // visible y termina en la última. Si no, aparecer en su lugar se lee como un viaje desde la esquina.
      while (i0 < i1 && S[i0].o < 0.05 && S[i0 + 1].o < 0.05) i0++;
      if (i0 < i1 && S[i0].o < 0.05 && S[i0].cx === 0 && S[i0].cy === 0) i0++;
      while (i1 > i0 && S[i1].o < 0.05 && S[i1 - 1].o < 0.05) i1--;
      if (i1 > i0 && S[i1].o < 0.05 && S[i1].cx === 0 && S[i1].cy === 0) i1--;
      if (i1 - i0 < 2) continue;
      const P = S.slice(i0, i1 + 1);
      const a = P[0], z = P[P.length - 1];
      if (Math.max(...P.map((e) => e.o)) < 0.05) continue;     // invisible todo el tramo
      const Dx = z.cx - a.cx, Dy = z.cy - a.cy, dist = Math.hypot(Dx, Dy);
      let largo = 0;
      const pasos = [];
      for (let k = 1; k < P.length; k++) { const d = Math.hypot(P[k].cx - P[k - 1].cx, P[k].cy - P[k - 1].cy); largo += d; pasos.push(d); }
      const diag = Math.hypot(W, H);
      const tipo = dist >= Math.max(6, 0.01 * diag) && dist >= 0.3 * largo ? 'traslacion'
        : largo >= Math.max(6, 0.01 * diag) ? 'vaiven'
        : (Math.abs(z.sx - a.sx) > 0.02 || Math.abs(z.sy - a.sy) > 0.02 || P.some((e) => Math.abs(e.sx - a.sx) > 0.02)) ? 'escala'
        : Math.abs(z.rot - a.rot) > 1 ? 'rotacion' : 'opacidad';
      const m = { nombre, j, i0, i1, t0: muestras[i0].t, t1: muestras[i1].t, dur: muestras[i1].t - muestras[i0].t, tipo,
                  dist, largo, pasos, P,
                  entrada: a.o < 0.5 || fuera(a) || Math.min(Math.abs(a.sx), Math.abs(a.sy)) < 0.05,
                  salida: z.o < 0.5 || fuera(z) || Math.min(Math.abs(z.sx), Math.abs(z.sy)) < 0.05 };
      // Perfil de progreso del canal principal, para comparar curvas entre movimientos.
      let prog;
      if (tipo === 'traslacion') {
        const ux = Dx / dist, uy = Dy / dist;
        prog = P.map((e) => ((e.cx - a.cx) * ux + (e.cy - a.cy) * uy) / dist);
        m.dir = [ux, uy];
        m.desvio = Math.max(...P.map((e) => Math.abs((e.cx - a.cx) * uy - (e.cy - a.cy) * ux))) / dist;
      } else if (tipo === 'escala') {
        const s0 = a.sx, s1 = z.sx; prog = P.map((e) => (Math.abs(s1 - s0) > 1e-3 ? (e.sx - s0) / (s1 - s0) : 0));
      } else if (tipo === 'opacidad') {
        prog = P.map((e) => (Math.abs(z.o - a.o) > 1e-3 ? (e.o - a.o) / (z.o - a.o) : 0));
      } else prog = P.map(() => 0);
      m.prog = prog;
      todos.push(m);
    }
  });
  return todos;
}

// ---------------- análisis ----------------
export function analizar(datos, { registro = 'motion' } = {}) {
  const { fps, ancho: W, alto: H, muestras, nombres, errores = [] } = datos;
  const movs = movimientos(datos);
  const tras = movs.filter((m) => m.tipo === 'traslacion');
  const out = [];
  const ui = registro === 'ui';

  if (errores.length) out.push({ titulo: 'Errores en la consola', estado: 'alerta', valor: errores.length, hallazgos: errores.slice(0, 5),
    consejo: 'Un error a mitad de la animación deja cuadros congelados: arreglalo antes de medir.' });
  if (!movs.length) {
    out.push({ titulo: 'Movimiento', estado: 'alerta', valor: 0, consejo: 'No se movió nada de lo que se mide. ¿El selector apunta a lo que se anima? ¿El reloj responde (ver modo)?' });
    return { chequeos: out, movimientos: movs };
  }

  // Slow in / slow out: velocidad constante y quiebres de velocidad.
  const mecanicos = [], quiebres = [], frenos = [], secos = [];
  for (const m of tras) {
    const interior = m.pasos.slice(1, -1);
    const vmax = Math.max(...m.pasos);
    if (interior.length >= 5) {
      const cv = desvio(interior) / (media(interior) || 1);
      if (cv < U.mecanicoCV) mecanicos.push(`${m.nombre} ${seg(m.t0)}–${seg(m.t1)}: rapidez constante (CV ${f2(cv)})`);
    }
    for (let k = 1; k < m.pasos.length - 2; k++) {
      if (Math.abs(m.pasos[k + 1] - m.pasos[k]) > U.saltoVel * vmax) { quiebres.push(`${m.nombre} en t=${seg(muestras[m.i0 + k + 1].t)}: la rapidez salta ${pct(Math.abs(m.pasos[k + 1] - m.pasos[k]) / vmax)} de la máxima en un cuadro`); break; }
    }
    const ultimo = m.pasos[m.pasos.length - 1] / vmax, primero = m.pasos[0] / vmax;
    const zf = m.P[m.P.length - 1];
    if (!m.salida && zf.o > 0.9 && ultimo > U.frenoSeco) frenos.push(`${m.nombre} en t=${seg(m.t1)}: llega a ${pct(ultimo)} de su rapidez máxima y se clava`);
    if (!m.entrada && m.P[0].o > 0.9 && primero > U.frenoSeco) secos.push(`${m.nombre} en t=${seg(m.t0)}: arranca a ${pct(primero)} de su rapidez máxima`);
  }
  out.push({ titulo: 'Slow in / slow out: nada a velocidad constante', estado: mecanicos.length ? 'alerta' : 'ok', valor: mecanicos.length, hallazgos: mecanicos,
    consejo: 'Lo que tiene masa acelera y desacelera. Usá una curva por rol (entrada desacelera, salida acelera); lineal solo para rotaciones continuas o contadores.',
    fuente: 'canon (Thomas & Johnston); estudio: Dragicevic et al. 2011, error de seguimiento 0,28 con slow in/out vs 0,49 constante' });
  out.push({ titulo: 'Spacing sin quiebres: la rapidez no salta de un cuadro al otro', estado: quiebres.length ? 'alerta' : 'ok', valor: quiebres.length, hallazgos: quiebres,
    consejo: 'Un salto de rapidez en el medio es un cambio de curva entre claves. Encadená claves con la misma velocidad en el empalme o usá un solo tramo con la curva entera.',
    fuente: 'canon (Lasseter: continuidad de 2.º y 3.er orden); umbral: propuesta' });
  out.push({ titulo: 'Llegadas: nada se clava en seco', estado: frenos.length ? (ui ? 'info' : 'alerta') : 'ok', valor: frenos.length, hallazgos: frenos,
    consejo: 'Que llegue desacelerando, o con una pasada chica, o con squash si es un impacto. Si es un choque a propósito, que lo acompañe algo (temblor, aplastado, sonido).',
    fuente: 'canon (Thomas & Johnston: "nada se detiene de golpe"); umbral: propuesta' });
  if (secos.length) out.push({ titulo: 'Arranques en seco de algo que ya estaba a la vista', estado: 'info', valor: secos.length, hallazgos: secos,
    consejo: 'Válido si responde a un clic (UI). En una pieza, una anticipación corta o un slow out le da peso.', fuente: 'canon (Williams, Lasseter)' });

  // Anticipación y follow-through (pasada).
  const conPasada = [], excesos = [], anticipan = [], grandesSin = [];
  for (const m of movs) {
    if (!['traslacion', 'escala'].includes(m.tipo)) continue;
    const pr = m.prog;
    const pico = Math.max(...pr), kp = pr.indexOf(pico);
    const pasada = pico - 1;
    if (pasada > U.pasadaMinima && kp < pr.length - 1) {
      conPasada.push(m);
      if (pasada > (ui ? U.pasadaUI : U.pasadaMotion)) excesos.push(`${m.nombre} (${m.tipo}) en t=${seg(m.t0)}: se pasa ${pct(pasada)}`);
    }
    const prev = pr.slice(0, Math.max(2, Math.floor(pr.length * 0.5)));
    const fondo = Math.min(...prev);
    const cuadros = prev.filter((x) => x < -U.anticipaMin * 0.5).length;
    if (-fondo > U.anticipaMin && cuadros >= 2) anticipan.push(`${m.nombre} en t=${seg(m.t0)}: retrocede ${pct(-fondo)} durante ${cuadros} cuadros`);
    else if (m.tipo === 'traslacion' && !m.entrada && m.dist > U.grande * W) grandesSin.push(`${m.nombre} en t=${seg(m.t0)} (${Math.round(m.dist)} px)`);
  }
  const limite = ui ? U.pasadaUI : U.pasadaMotion;
  out.push({ titulo: `Follow-through: pasadas dentro de rango (≤ ${pct(limite)} en ${registro})`, estado: excesos.length ? 'alerta' : 'ok', valor: excesos.length, hallazgos: excesos,
    consejo: ui ? 'En UI, rebote apenas perceptible (bounce ≤ 0,15–0,3 de Apple, ζ ≥ 0,7). Opacidad y color sin rebote.' : 'Guardá la pasada grande para el momento héroe del beat; el resto, sutil.',
    fuente: ui ? 'plataforma (Apple WWDC23, Material 3 ζ 0,9)' : 'propuesta (techo de cartoon: Garcia 2008)' });
  const relevantes = movs.filter((m) => ['traslacion', 'escala'].includes(m.tipo)).length;
  if (relevantes >= 3 && conPasada.length / relevantes > 0.6) {
    out.push({ titulo: 'Rebote en todo', estado: 'alerta', valor: `${conPasada.length}/${relevantes}`,
      hallazgos: conPasada.slice(0, 6).map((m) => `${m.nombre} en t=${seg(m.t0)}`),
      consejo: 'Si todo rebota, nada se destaca: la pasada es un acento. Dejala en lo protagonista y que el resto llegue desacelerando.', fuente: 'plataforma (Kowalski, Apple); propuesta' });
  }
  if (ui) {
    out.push({ titulo: 'UI: sin anticipación (la respuesta empieza en el cuadro del input)', estado: anticipan.length ? 'alerta' : 'ok', valor: anticipan.length, hallazgos: anticipan,
      consejo: 'En interfaz, retroceder antes de responder se siente como demora.', fuente: 'plataforma (Willenskomer, Kowalski)' });
  } else {
    out.push({ titulo: 'Anticipación', estado: 'info', valor: anticipan.length, hallazgos: anticipan.length ? anticipan : grandesSin.slice(0, 5).map((s) => `sin anticipación: ${s}`),
      consejo: 'No es obligatoria. Sirve en los movimientos grandes o rápidos que el público tiene que leer: 4–10 % del recorrido en contra, 0,1–0,2 s antes (V.accion).',
      fuente: 'canon (Lasseter, Williams: 1–3 cuadros en contra); magnitud: propuesta' });
  }

  // Arcos.
  if (!ui) {
    const grandes = tras.filter((m) => m.dist > U.grande * W);
    const rectas = grandes.filter((m) => m.desvio < U.rectaDesvio);
    out.push({ titulo: 'Arcos: lo grande no viaja todo en línea recta', estado: grandes.length >= 3 && rectas.length === grandes.length ? 'alerta' : (rectas.length ? 'info' : 'ok'),
      valor: `${rectas.length}/${grandes.length} rectos`, hallazgos: rectas.slice(0, 6).map((m) => `${m.nombre} en t=${seg(m.t0)}: desvío ${pct(m.desvio)} de la cuerda`),
      consejo: 'Lo orgánico viaja en arco (V.arco, V.camino, con el timing aparte). Lo mecánico y los reacomodos de layout van rectos con derecho.',
      fuente: 'canon (Thomas & Johnston; Lasseter: separar camino y timing)' });
  }

  // Squash & stretch: área y entradas desde cero.
  const volumen = [], desdeCero = [], estrobo = [];
  for (const m of movs) {
    const z = m.P[m.P.length - 1];
    const areaRef = Math.abs(z.sx * z.sy) || 1;
    let peor = 0;
    for (const e of m.P) {
      if (!e.sy) continue;
      if (Math.abs(e.sx / e.sy - 1) > U.anisotropia) peor = Math.max(peor, Math.abs((e.sx * e.sy) / areaRef - 1));
    }
    if (peor > U.areaError) volumen.push(`${m.nombre} en t=${seg(m.t0)}: el área cambia ${pct(peor)} mientras se deforma`);
    if (m.entrada) {
      const primero = m.P.find((e) => e.o > 0.05);
      if (primero && Math.min(Math.abs(primero.sx), Math.abs(primero.sy)) < U.escalaMinEntrada) desdeCero.push(`${m.nombre} en t=${seg(m.t0)}: aparece a escala ${f2(Math.min(primero.sx, primero.sy))}`);
    }
    if (m.tipo === 'traslacion') {
      const [ux, uy] = m.dir;
      const ext = Math.abs(m.P[0].w * ux) + Math.abs(m.P[0].h * uy);
      const salto = Math.max(...m.pasos);
      const estira = m.P.some((e) => e.sy && Math.abs(e.sx / e.sy - 1) > U.anisotropia);
      if (salto > ext && !estira) estrobo.push(`${m.nombre} en t=${seg(m.t0)}: avanza ${Math.round(salto)} px en un cuadro y mide ${Math.round(ext)} px en esa dirección`);
    }
  }
  out.push({ titulo: 'Squash & stretch: conserva el área', estado: volumen.length ? 'alerta' : 'ok', valor: volumen.length, hallazgos: volumen,
    consejo: 'Si estira en un eje, que afine en el otro (sx·sy = 1): V.estiramiento y V.aplastar ya lo hacen.', fuente: 'canon (Lasseter: volumen constante)' });
  out.push({ titulo: 'Entradas: nada aparece desde escala cero', estado: desdeCero.length ? 'alerta' : 'ok', valor: desdeCero.length, hallazgos: desdeCero,
    consejo: 'Entrá desde 0,9–0,95 con opacidad, o desde otro objeto (cloning, transformación).', fuente: 'plataforma (Kowalski; Willenskomer: cloning)' });
  if (estrobo.length) out.push({ titulo: 'Saltos estroboscópicos', estado: 'info', valor: estrobo.length, hallazgos: estrobo.slice(0, 5),
    consejo: 'Sin motion blur, estirá el objeto en la dirección del movimiento hasta que las posiciones se toquen (Lasseter). Con el blur de toma render alcanza.',
    fuente: 'canon (Lasseter 1987)' });

  // Timing: misma curva y duración para todo; duración que ignora la distancia; salidas.
  const huella = (m) => [Math.round(m.dur / 0.02), ...[0.25, 0.5, 0.75].map((u) => Math.round(interp(m.prog.map((_, k) => k / (m.prog.length - 1)), m.prog, u) / 0.05))].join(',');
  const conCurva = movs.filter((m) => m.tipo !== 'vaiven' && m.tipo !== 'rotacion');
  if (conCurva.length >= 4) {
    const cuenta = new Map();
    for (const m of conCurva) cuenta.set(huella(m), (cuenta.get(huella(m)) || 0) + 1);
    const [h, c] = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0];
    const share = c / conCurva.length;
    out.push({ titulo: 'Timing: no todo con la misma curva y duración', estado: share >= U.mismaCurva ? 'alerta' : 'ok', valor: pct(share),
      detalle: `${c} de ${conCurva.length} movimientos comparten duración ${(+h.split(',')[0] * 0.02).toFixed(2)} s y la misma curva`,
      consejo: 'El timing dice qué pasa: elegí la duración por intención (V.duracion) y la curva por rol. Lo grande tarda más que lo chico.',
      fuente: 'canon (timing); plataforma (Fluent, Material)' });
  }
  if (tras.length >= 4) {
    const ds = tras.map((m) => m.dist), durs = tras.map((m) => m.dur);
    const ratio = Math.max(...ds) / Math.max(1, Math.min(...ds));
    const cv = desvio(durs) / (media(durs) || 1);
    out.push({ titulo: 'Duración según distancia', estado: ratio >= 3 && cv < U.durCV ? 'alerta' : 'ok', valor: `×${ratio.toFixed(1)} distancia, CV duración ${f2(cv)}`,
      consejo: 'Recorridos muy distintos con la misma duración: lo lejano se ve apurado y lo cercano lento. V.duracionPorDistancia escala con la raíz.',
      fuente: 'plataforma (Fluent: más grande, más tiempo; Material)' });
  }
  // Una salida que se encima en tiempo y lugar con una entrada es una transformación (una forma se
  // vuelve otra), no una salida: no entra en la comparación.
  const caja = (e) => [e.cx - e.w / 2, e.cy - e.h / 2, e.cx + e.w / 2, e.cy + e.h / 2];
  const tocan = (a, b) => { const [a0, a1, a2, a3] = caja(a), [b0, b1, b2, b3] = caja(b); return a0 < b2 && b0 < a2 && a1 < b3 && b1 < a3; };
  const ultimoVisible = (m) => [...m.P].reverse().find((e) => e.o > 0.05) || m.P[0];
  const primeroVisible = (m) => m.P.find((e) => e.o > 0.05) || m.P[m.P.length - 1];
  const traspasos = new Set();
  for (const s of movs.filter((m) => m.salida && !m.entrada)) {
    for (const e of movs.filter((m) => m.entrada && !m.salida && m.j !== s.j)) {
      if (e.t0 <= s.t1 + 0.15 && e.t1 >= s.t0 && tocan(ultimoVisible(s), primeroVisible(e))) { traspasos.add(s); traspasos.add(e); }
    }
  }
  const entradas = movs.filter((m) => m.entrada && !m.salida && !traspasos.has(m)), salidas = movs.filter((m) => m.salida && !m.entrada && !traspasos.has(m));
  if (entradas.length && salidas.length) {
    const de = media(entradas.map((m) => m.dur)), ds = media(salidas.map((m) => m.dur));
    out.push({ titulo: 'Salidas más cortas que entradas', estado: ds >= de ? 'alerta' : 'ok', valor: `${seg(ds)} vs ${seg(de)}`,
      consejo: 'Lo que se va ya no importa: salidas de 45–90 % de la entrada, acelerando.', fuente: 'plataforma (Material: 195 ms vs 225 ms)' });
  }
  if (ui) {
    const lentos = movs.filter((m) => m.dur > U.duracionUI && m.tipo !== 'vaiven').map((m) => `${m.nombre} en t=${seg(m.t0)}: ${seg(m.dur)}`);
    out.push({ titulo: 'UI: duraciones ≤ 400 ms', estado: lentos.length ? 'alerta' : 'ok', valor: lentos.length, hallazgos: lentos.slice(0, 6),
      consejo: 'UI: 150–300 ms; lo grande o lejano, hasta 400.', fuente: 'plataforma (Material, Kowalski)' });
  }

  // Overlap y staging: lo que arranca y para junto; cuántos protagonistas a la vez.
  const rigidos = (a, b) => a.i0 === b.i0 && a.i1 === b.i1 && a.pasos.length === b.pasos.length &&
    a.P.every((e, k) => k === 0 || Math.abs((e.cx - a.P[k - 1].cx) - (b.P[k].cx - b.P[k - 1].cx)) < 0.5 && Math.abs((e.cy - a.P[k - 1].cy) - (b.P[k].cy - b.P[k - 1].cy)) < 0.5);
  const vistos = new Set(), juntos = [];
  for (const m of movs) {
    if (vistos.has(m)) continue;
    const grupo = movs.filter((x) => !vistos.has(x) && Math.abs(x.i0 - m.i0) <= 1 && Math.abs(x.i1 - m.i1) <= 1);
    const unicos = [];
    for (const g of grupo) if (!unicos.some((u) => rigidos(u, g))) unicos.push(g);
    grupo.forEach((g) => vistos.add(g));
    if (new Set(unicos.map((u) => u.nombre)).size >= 3) juntos.push(`t=${seg(m.t0)}–${seg(m.t1)}: ${[...new Set(unicos.map((u) => u.nombre))].join(', ')}`);
  }
  out.push({ titulo: 'Overlap: las partes no arrancan y paran en el mismo cuadro', estado: juntos.length ? 'alerta' : 'ok', valor: juntos.length, hallazgos: juntos.slice(0, 5),
    consejo: 'Desfasá llegadas: lo pesado primero, lo liviano 1–3 cuadros después (V.seguir, V.seguidor). "Una acción no termina del todo antes de que empiece la otra".',
    fuente: 'canon (Lasseter: arrastre proporcional al peso; Luxo Jr. 2 cuadros)' });

  let activos = 0, tumulto = 0;
  const ejemplos = [];
  for (let i = 0; i < muestras.length - 1; i++) {
    const E = nombres.map((_, j) => {
      const a = muestras[i].els[j], b = muestras[i + 1].els[j];
      if (Math.max(a.o, b.o) < 0.05) return { e: 0 };
      const area = Math.max(1, b.w * b.h);
      const dx = b.cx - a.cx, dy = b.cy - a.cy;
      return { e: Math.hypot(dx, dy) * Math.sqrt(area) + Math.abs(b.w * b.h - a.w * a.h) + Math.abs(b.o - a.o) * area, dx, dy };
    });
    const max = Math.max(...E.map((x) => x.e));
    if (max < 1e-4 * W * H) continue;
    activos++;
    const dom = E.map((x, j) => ({ ...x, j })).filter((x) => x.e > U.fuerte * max);
    const grupos = [];
    for (const d of dom) if (!grupos.some((g) => Math.abs(g.dx - d.dx) < 0.5 && Math.abs(g.dy - d.dy) < 0.5)) grupos.push(d);
    if (grupos.length >= U.dominantes) { tumulto++; if (ejemplos.length < 4 && (!ejemplos.length || muestras[i].t - ejemplos[ejemplos.length - 1].t > 0.5)) ejemplos.push({ t: muestras[i].t, quienes: grupos.map((g) => nombres[g.j]) }); }
  }
  const fr = activos ? tumulto / activos : 0;
  out.push({ titulo: 'Staging: una idea por vez', estado: fr > U.fraccionTumulto ? 'alerta' : 'ok', valor: pct(fr),
    detalle: `cuadros con ${U.dominantes}+ protagonistas moviéndose fuerte, sobre los cuadros con movimiento`,
    hallazgos: ejemplos.map((e) => `t=${seg(e.t)}: ${e.quienes.join(', ')}`),
    consejo: 'El ojo sigue una cosa. Que el resto espere, acompañe chico o ya esté quieto.', fuente: 'canon (Lasseter: en Luxo Jr. nunca actúan los dos a la vez)' });

  // Stagger mecánico: escalones idénticos.
  const porInicio = [...movs].filter((m) => m.tipo !== 'vaiven').sort((a, b) => a.t0 - b.t0);
  let mejor = [];
  for (let s = 0; s < porInicio.length; s++) {
    const run = [porInicio[s]];
    for (let k = s + 1; k < porInicio.length; k++) {
      const g0 = run.length > 1 ? run[1].t0 - run[0].t0 : null, g = porInicio[k].t0 - run[run.length - 1].t0;
      if (g <= 0.5 / fps) continue;
      if (g0 === null || (Math.abs(g - g0) < 0.6 / fps && Math.abs(porInicio[k].dur - run[0].dur) < 1 / fps)) run.push(porInicio[k]); else break;
    }
    if (run.length > mejor.length) mejor = run;
  }
  if (mejor.length >= 4) out.push({ titulo: 'Stagger de paso fijo', estado: 'info', valor: mejor.length,
    detalle: `${mejor.map((m) => m.nombre).join(', ')}: mismo escalón (${seg(mejor[1].t0 - mejor[0].t0)}) y misma duración`,
    consejo: 'El escalonado no ayuda a seguir el movimiento (Chevalier 2014); sirve para mostrar orden o jerarquía. Si no comunica eso, agrupá o variá.',
    fuente: 'estudio (Chevalier, Dragicevic & Franconeri 2014)' });

  // Timing como lectura: qué dice cada duración.
  out.push({ titulo: 'Lectura del timing (qué comunica cada duración)', estado: 'info', valor: movs.length,
    hallazgos: movs.filter((m) => m.tipo !== 'opacidad').slice(0, 12).map((m) => `${m.nombre} ${m.tipo} t=${seg(m.t0)}: ${seg(m.dur)} → "${lectura(m.dur)}"`),
    consejo: 'Compará con lo que querías decir. La tabla viene de Whitaker & Halas vía Lasseter.', fuente: 'canon (tabla de intercalados); conversión a segundos: propuesta' });

  return { chequeos: out, movimientos: movs };
}
