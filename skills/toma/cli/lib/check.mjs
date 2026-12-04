// toma check: la puerta antes de mostrar un corte. Lo que antes eran reglas escritas, acá se mide.
//
// Rápido por diseño: la sonda se reparte en procesos (la composición es f(t)) y captura a un cuarto de resolución,
// porque esas capturas solo miden quietud; las cajas y los tamaños salen del DOM, que no depende de la escala. La
// medición de principios-animacion corre al mismo tiempo, y si nada cambió desde el último check, se reusa.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, escribirJSON, args, imprimirReporte, SKILL_DIR, contraste, skillHermana, leerJSON } from './util.mjs';
import { abrir, cerrar } from './navegador.mjs';
import { catalogo } from './look.mjs';
import { medir } from './sonido.mjs';
import { trabajadores, hijo } from './paralelo.mjs';

// Umbrales en un solo lugar. toma.json puede cambiar cualquiera con "umbrales".
export const U = {
  cadenciaCV: 0.25,          // los beats no pueden durar todos lo mismo
  quietudFraccion: 0.2,      // al menos 20 % de los frames sin movimiento
  quietudTramo: 0.8,         // y un tramo quieto de 0.8 s o más
  difQuieto: 0.5,            // diferencia media (0–255) por debajo de la cual un frame se considera quieto
  continuidad: 0.6,          // fracción de cortes entre beats donde algo visible pasa de un lado al otro
  ventanaCorte: 0.25,        // segundos a cada lado del corte para buscar lo que lo cruza
  movimientoPx: 0.75,        // desplazamiento mínimo para contar como movimiento
  lecturaBase: 0.3, lecturaPorCaracter: 0.05, lecturaMax: 4,  // tiempo mínimo en pantalla para leer
  derivaPxSeg: 40,           // un texto entero que se mueve más lento que esto (px/s) no está viajando: repta
  derivaTramo: 1,            // segundos seguidos reptando para alertar
  escalaSonda: 0.25,         // las capturas de la sonda solo miden quietud: alcanza con un cuarto de resolución
};

function umbralLetra(cfg) {
  // Pensado para verse en un celular: vertical y cuadrado piden letra más grande relativa al ancho.
  return cfg.ancho >= cfg.alto ? Math.round(cfg.alto * 0.026) : Math.round(cfg.ancho * 0.04);
}

function zonaSegura(cfg) {
  // En vertical, las redes tapan arriba y abajo con su interfaz.
  return cfg.alto > cfg.ancho ? { arriba: cfg.alto * 0.13, abajo: cfg.alto * 0.82 } : { arriba: 0, abajo: cfg.alto };
}

// Cada chequeo tiene una clave: toma.json puede apagarlo ("reglas": { "continuidad": false }) cuando el formato lo
// justifica, con el motivo en "reglas_motivo". Lo apagado se sigue informando, como info y con el motivo.
function aplicarReglas(chequeos, cfg) {
  const reglas = cfg.reglas || {};
  return chequeos.map((c) => {
    if (!c.clave || reglas[c.clave] !== false) return c;
    const motivo = cfg.reglas_motivo?.[c.clave];
    return { ...c, estado: c.estado === 'alerta' ? 'info' : c.estado,
             detalle: [c.detalle, `regla apagada en toma.json${motivo ? ` (${motivo})` : ''}`].filter(Boolean).join(' · ') };
  });
}

// ---------------- chequeos estáticos ----------------
function chequeosEstaticos(raiz, cfg) {
  const out = [];
  const design = path.join(raiz, 'DESIGN.md');
  if (!fs.existsSync(design)) {
    out.push({ clave: 'design', titulo: 'DESIGN.md', estado: 'alerta', valor: 'no existe', consejo: 'Creá el proyecto con `toma init` o escribilo antes de animar.' });
  } else {
    const md = fs.readFileSync(design, 'utf8');
    const lineas = md.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /<completar/.test(l));
    out.push({ clave: 'design', titulo: 'DESIGN.md sin decisiones pendientes', estado: lineas.length ? 'alerta' : 'ok', valor: `${lineas.length} pendientes`,
               hallazgos: lineas.map(([n, l]) => `L${n}: ${l.trim().slice(0, 90)}`),
               consejo: 'Cada <completar> es una decisión: tomala y escribila, o borrá la línea si no aplica.' });
  }

  const comp = fs.readFileSync(path.join(raiz, cfg.comp), 'utf8');
  const sinComentarios = comp.replace(/<!--[\s\S]*?-->/g, '');
  const plantilla = (sinComentarios.match(/<[^>]*\sdata-plantilla[\s>=]/g) || []).length;
  out.push({ clave: 'plantilla', titulo: 'Restos de la plantilla de ejemplo', estado: plantilla ? 'alerta' : 'ok', valor: plantilla,
             consejo: 'Reemplazá los elementos con data-plantilla por los del concepto elegido; no copies el ejemplo.' });

  const tracks = (sinComentarios.match(/\sdata-track=/g) || []).length;
  out.push({ clave: 'track', titulo: 'Elementos medibles (data-track)', estado: tracks ? 'ok' : 'alerta', valor: tracks,
             consejo: 'Marcá con data-track lo que se mueve y lo que cruza de un beat a otro; sin eso no se mide continuidad.' });

  // Código que rompe el contrato de f(t).
  const hallazgos = [];
  const archivos = [cfg.comp, ...fs.readdirSync(raiz).filter((f) => /\.(m?js|css)$/.test(f) && !['motion.js', 'toma.config.js'].includes(f))];
  for (const f of new Set(archivos)) {
    const txt = fs.readFileSync(path.join(raiz, f), 'utf8');
    txt.split('\n').forEach((l, i) => {
      if (/Math\.random\(/.test(l)) hallazgos.push(`${f}:${i + 1}  Math.random → usá M.azar(semilla)`);
      if (/\b(setTimeout|setInterval)\s*\(/.test(l)) hallazgos.push(`${f}:${i + 1}  timer → derivá todo de t`);
      if (/(^|[;{\s])(transition|animation)\s*:/.test(l) || /@keyframes/.test(l)) hallazgos.push(`${f}:${i + 1}  CSS transition/animation → el render es por frame`);
    });
  }
  out.push({ clave: 'contrato', titulo: 'Contrato f(t): sin azar, timers ni animaciones CSS', estado: hallazgos.length ? 'alerta' : 'ok',
             valor: hallazgos.length, hallazgos, consejo: 'seek(t) tiene que dejar la escena igual siempre que se llame con el mismo t.' });

  // Look: tipografías por defecto y contraste.
  const defaults = catalogo().tipografias_por_defecto;
  const css = fs.existsSync(path.join(raiz, 'look.css')) ? fs.readFileSync(path.join(raiz, 'look.css'), 'utf8') : '';
  const usadas = defaults.filter((f) => new RegExp(`['"]${f}['"]|family=${f.replace(/ /g, '\\+')}[:&]`).test(css + comp));
  out.push({ clave: 'tipografias', titulo: 'Tipografías por defecto', estado: usadas.length ? 'alerta' : 'ok', valor: usadas.join(', ') || 'ninguna',
             consejo: 'Si el brief no las pide, `toma look sortear` o `toma look listar`.' });
  if (cfg.look?.colores) {
    const c = cfg.look.colores;
    const kt = contraste(c.tinta, c.fondo), ka = contraste(c.acento, c.fondo);
    const bien = kt >= 4.5 && ka >= 2;
    out.push({ clave: 'contraste', titulo: 'Contraste del look', estado: bien ? 'ok' : 'alerta', valor: `tinta ${kt.toFixed(1)}:1, acento ${ka.toFixed(1)}:1`,
               consejo: 'Tinta sobre fondo ≥ 4,5:1; el acento tiene que distinguirse del fondo.' });
  }

  // Sonido: si hay mezcla, su loudness; si hay música cruda sin mezclar, avisar.
  if (cfg.mezcla && fs.existsSync(path.join(raiz, cfg.mezcla))) {
    try {
      const m = medir(requerirDelProyecto(raiz, 'ffmpeg-static'), path.join(raiz, cfg.mezcla));
      const bien = m.lufs !== null && Math.abs(m.lufs + 14) <= 1 && m.true_peak <= -0.7;
      out.push({ clave: 'mezcla', titulo: 'Mezcla: loudness y true peak', estado: bien ? 'ok' : 'alerta', valor: `${m.lufs} LUFS, ${m.true_peak} dBFS`,
                 consejo: 'Volvé a correr `toma sonido` (normaliza a -14 LUFS, pico ≤ -1).' });
    } catch { /* sin ffmpeg: lo reporta doctor */ }
  } else if (cfg.audio) {
    out.push({ clave: 'mezcla', titulo: 'Mezcla', estado: 'info', valor: 'música sin mezclar', detalle: '`toma sonido` suma efectos y normaliza el nivel' });
  }

  // Cadencia: duración de cada beat.
  const largos = cfg.beats.map((b, i) => (i + 1 < cfg.beats.length ? cfg.beats[i + 1].t : cfg.duracion) - b.t);
  if (largos.length >= 3) {
    const media = largos.reduce((x, y) => x + y) / largos.length;
    const cv = Math.sqrt(largos.reduce((s, x) => s + (x - media) ** 2, 0) / largos.length) / media;
    out.push({ clave: 'cadencia', titulo: 'Cadencia: variación del largo de los beats', estado: cv >= U.cadenciaCV ? 'ok' : 'alerta', valor: `CV ${cv.toFixed(2)}`,
               detalle: `objetivo ≥ ${U.cadenciaCV}; largos ${largos.map((x) => x.toFixed(1)).join(', ')} s`,
               consejo: 'Beats del mismo largo se leen como diapositivas. Alargá uno, cortá otro.' });
  } else {
    out.push({ clave: 'cadencia', titulo: 'Cadencia: variación del largo de los beats', estado: 'info', valor: `${largos.length} beats`, detalle: 'con menos de 3 beats no se evalúa' });
  }
  return out;
}

// ---------------- anti-slop-motion (si está instalada) ----------------
// python3 no existe en todos lados (en Windows suele ser python o py): se prueba en ese orden.
function python() {
  for (const p of ['python3', 'python', 'py']) {
    const r = spawnSync(p, ['--version'], { encoding: 'utf8' });
    if (r.status === 0 && /Python 3/.test(r.stdout + r.stderr)) return p;
  }
  return null;
}

function chequeoAntiSlop(raiz) {
  const auditor = skillHermana('anti-slop-motion', 'scripts', 'audit_motion.py');
  if (!fs.existsSync(auditor)) return [{ titulo: 'Auditor anti-slop-motion', estado: 'info', valor: 'no instalado' }];
  const py = python();
  if (!py) return [{ titulo: 'Auditor anti-slop-motion', estado: 'info', valor: 'sin Python 3', detalle: 'instalá Python 3 para el escaneo de código' }];
  const r = spawnSync(py, [auditor, 'scan', raiz, '--json'], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (r.status !== 0 && !r.stdout) return [{ titulo: 'Auditor anti-slop-motion', estado: 'info', valor: 'no se pudo correr', detalle: (r.stderr || '').slice(0, 120) }];
  const rep = JSON.parse(r.stdout);
  return rep.chequeos.filter((c) => c.clave !== 'design').map((c) => ({
    clave: `antislop-${c.clave}`, titulo: `anti-slop · ${c.titulo}`, estado: c.estado, valor: c.valor, detalle: c.detalle, consejo: c.consejo,
    hallazgos: (c.hallazgos || []).map((h) => `${h.archivo}:${h.linea}  ${h.match}`),
  }));
}

// ---------------- principios-animacion (si está instalada) ----------------
// Mide los 12 principios cuadro a cuadro sobre lo mismo que se renderiza (window.__toma.seek). Corre en su propio
// proceso, al mismo tiempo que la sonda.
function chequeoPrincipios(raiz, cfg) {
  const medidor = skillHermana('principios-animacion', 'scripts', 'principios.mjs');
  if (!fs.existsSync(medidor)) return Promise.resolve([{ titulo: 'Principios de animación', estado: 'info', valor: 'skill principios-animacion no instalada' }]);
  const fps = Math.min(30, cfg.fps);
  return new Promise((ok) => {
    const p = spawn(process.execPath, [medidor, 'medir', raiz, '--json', '--registro', 'motion', '--fps', String(fps)], { cwd: raiz });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', () => {
      let rep;
      try { rep = JSON.parse(out); } catch {
        ok([{ titulo: 'Principios de animación', estado: 'info', valor: 'no se pudo medir', detalle: (err || out).trim().slice(0, 160) }]);
        return;
      }
      ok(rep.chequeos.map((c) => ({ ...c, clave: `principios-${c.clave || c.titulo.split(':')[0].toLowerCase()}`, titulo: `principios · ${c.titulo}`,
                                    consejo: c.consejo && c.fuente ? `${c.consejo} (${c.fuente})` : c.consejo }))
        .concat(rep.grafico ? [{ titulo: 'principios · gráfico de espaciado', estado: 'info', valor: path.relative(raiz, rep.grafico) }] : []));
    });
  });
}

// ---------------- sonda en tiempo de ejecución ----------------
// Un tramo [desde, hasta) cada `paso`: cajas del DOM y diferencia de píxeles con la muestra anterior. Si el tramo no
// empieza en 0, se mira una muestra antes para que la primera diferencia también exista.
export async function sondaTramo(raiz, cfg, { desde, hasta, paso, escala = U.escalaSonda }) {
  const { PNG } = requerirDelProyecto(raiz, 'pngjs');
  const s = await abrir(raiz, cfg, { escala });
  const muestras = [];
  let previo = null;
  try {
    const k0 = Math.round(desde / paso), k1 = Math.round(hasta / paso);
    for (let k = Math.max(0, k0 - 1); k < k1; k++) {
      const t = k * paso;
      if (t > cfg.duracion - 1e-6) break;
      await s.seek(t);
      const els = await s.page.evaluate(() => {
        const opac = (el) => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
          const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= parseFloat(cs.opacity); } return o; };
        return [...document.querySelectorAll('[data-track]')].map((el) => {
          // Para texto se mide la tinta (el rango del contenido), no la caja del contenedor.
          const caja = el.getBoundingClientRect();
          let r = caja;
          if (el.dataset.role === 'titulo' || el.hasAttribute('data-leer')) {
            const rg = document.createRange(); rg.selectNodeContents(el);
            const rt = rg.getBoundingClientRect();
            if (rt.width && rt.height) r = rt;
          }
          const fs = parseFloat(getComputedStyle(el).fontSize);
          const escala = el.offsetHeight ? caja.height / el.offsetHeight : 1;
          return { n: el.dataset.track, rol: el.dataset.role || null, leer: el.hasAttribute('data-leer'),
                   x: r.x, y: r.y, w: r.width, h: r.height, o: opac(el), px: fs * escala,
                   chars: el.hasAttribute('data-leer') ? (el.innerText || '').trim().length : 0 };
        });
      });
      const png = PNG.sync.read(await s.captura());
      let dif = null;
      if (previo) {
        let suma = 0, n = 0;
        for (let p = 0; p < png.data.length; p += 4 * 3) { suma += Math.abs(png.data[p] - previo[p]) + Math.abs(png.data[p + 1] - previo[p + 1]) + Math.abs(png.data[p + 2] - previo[p + 2]); n += 3; }
        dif = suma / n;
      }
      previo = png.data;
      if (k >= k0) muestras.push({ t: +t.toFixed(3), dif, els });
    }
  } finally {
    await cerrar(s);
  }
  return { muestras, errores: s.errores };
}

// La sonda entera, repartida en procesos `toma _sonda`.
export async function sonda(raiz, cfg, paso, { n } = {}) {
  const pasos = Math.ceil(cfg.duracion / paso - 1e-6);
  const cuantos = Math.max(1, Math.min(trabajadores(n, { porTrabajadorGB: 0.5 }), Math.floor(pasos / 20)));
  const dir = path.join(raiz, '.toma');
  fs.mkdirSync(dir, { recursive: true });
  const partes = Array.from({ length: cuantos }, (_, i) => [Math.round((pasos * i) / cuantos), Math.round((pasos * (i + 1)) / cuantos)]);
  const salidas = partes.map((_, i) => path.join(dir, `sonda-${i}.json`));
  await Promise.all(partes.map(([a, b], i) => hijo(['_sonda', '--desde', String(a * paso), '--hasta', String(b * paso),
    '--paso', String(paso), '--salida', salidas[i]], { cwd: raiz })));
  const datos = { muestras: [], errores: [] };
  for (const f of salidas) {
    const d = leerJSON(f);
    datos.muestras.push(...d.muestras);
    datos.errores.push(...d.errores);
    fs.rmSync(f, { force: true });
  }
  datos.errores = [...new Set(datos.errores)];
  return datos;
}

export async function comandoSonda(argv) {
  const a = args(argv, { desde: 'val', hasta: 'val', paso: 'val', salida: 'val' });
  const { raiz, cfg } = leerProyecto();
  const d = await sondaTramo(raiz, cfg, { desde: Number(a.desde), hasta: Number(a.hasta), paso: Number(a.paso) });
  fs.writeFileSync(a.salida, JSON.stringify(d));
  return 0;
}

function analizar(cfg, { muestras, errores }, paso) {
  const out = [];
  const W = cfg.ancho, H = cfg.alto;
  const visible = (e) => e.o > 0.05 && e.w > 0 && e.h > 0 && e.x < W && e.y < H && e.x + e.w > 0 && e.y + e.h > 0;
  const en = (t) => muestras.reduce((m, s) => (Math.abs(s.t - t) < Math.abs(m.t - t) ? s : m));
  const mov = (a, b) => Math.abs(a.x - b.x) > U.movimientoPx || Math.abs(a.y - b.y) > U.movimientoPx ||
    Math.abs(a.w - b.w) > U.movimientoPx || Math.abs(a.h - b.h) > U.movimientoPx || Math.abs(a.o - b.o) > 0.02;

  out.push({ clave: 'consola', titulo: 'Errores en la consola de la página', estado: errores.length ? 'alerta' : 'ok', valor: errores.length,
             hallazgos: errores.slice(0, 5), consejo: 'Un error a mitad de la pieza deja frames congelados o vacíos.' });

  // Quietud medida en píxeles.
  const difs = muestras.filter((m) => m.dif !== null);
  const quietos = difs.map((m) => m.dif < U.difQuieto);
  let mejor = 0, racha = 0;
  for (const q of quietos) { racha = q ? racha + 1 : 0; mejor = Math.max(mejor, racha); }
  const frac = quietos.filter(Boolean).length / Math.max(1, quietos.length);
  const tramo = mejor * paso;
  out.push({ clave: 'quietud', titulo: 'Quietud: frames sin movimiento', estado: frac >= U.quietudFraccion && tramo >= U.quietudTramo ? 'ok' : 'alerta',
             valor: `${Math.round(frac * 100)} %`, detalle: `tramo quieto más largo ${tramo.toFixed(1)} s; objetivo ≥ ${U.quietudFraccion * 100} % y ≥ ${U.quietudTramo} s`,
             consejo: 'Sin pausas el movimiento no aterriza: dejá que el protagonista llegue y se quede quieto.' });

  // Continuidad: qué cruza cada corte entre beats.
  const cortes = cfg.beats.slice(1);
  if (cortes.length) {
    const detalle = [];
    let conCarry = 0;
    for (const b of cortes) {
      const antes = en(b.t - U.ventanaCorte), medio = en(b.t), despues = en(b.t + U.ventanaCorte);
      const cruzan = antes.els.filter((e) => {
        const m = medio.els.find((x) => x.n === e.n), d = despues.els.find((x) => x.n === e.n);
        return m && d && visible(e) && visible(m) && visible(d) && (mov(e, m) || mov(m, d));
      }).map((e) => e.n);
      if (cruzan.length) conCarry++;
      detalle.push(`"${b.nombre}" (t=${b.t}): ${cruzan.length ? 'lo cruza ' + cruzan.join(', ') : 'NADA lo cruza: corte de diapositiva'}`);
    }
    const score = conCarry / cortes.length;
    out.push({ clave: 'continuidad', titulo: 'Continuidad: cortes con algo que pasa al beat siguiente', estado: score >= U.continuidad ? 'ok' : 'alerta',
               valor: score.toFixed(2), detalle: `objetivo ≥ ${U.continuidad}`, hallazgos: detalle,
               consejo: 'En cada corte, algo visible tiene que sobrevivir y transformarse en el beat siguiente (marcalo con data-track).' });
  }

  // Títulos: aterrizan y se quedan quietos; no salen del cuadro.
  const zona = zonaSegura(cfg);
  const titulos = [...new Set(muestras.flatMap((m) => m.els.filter((e) => e.rol === 'titulo').map((e) => e.n)))];
  const flotan = [], fuera = [];
  for (const n of titulos) {
    const serie = muestras.map((m) => ({ t: m.t, e: m.els.find((x) => x.n === n) })).filter((s) => s.e);
    let aterrizo = false, quietoDesde = null, movDespues = 0, llenos = 0;
    const signo = { y: 0, h: 0 }, vueltas = { y: 0, h: 0 };
    for (let i = 1; i < serie.length; i++) {
      const a = serie[i - 1].e, b = serie[i].e;
      const lleno = b.o >= 0.95;
      const saliendo = serie.slice(i, i + Math.ceil(0.4 / paso) + 1).some((s) => s.e.o < 0.9);
      if (lleno && !mov(a, b)) { quietoDesde ??= serie[i].t; if (serie[i].t - quietoDesde >= 0.3) aterrizo = true; }
      else quietoDesde = null;
      if (aterrizo && lleno && mov(a, b) && !saliendo) movDespues++;
      // Lo que nunca se queda quieto también flota: se mira pasada la entrada y antes de la salida.
      // Una entrada o una salida van en un solo sentido; ir y volver mientras está entero es oscilar.
      if (lleno && b.o >= 0.95 && a.o >= 0.95) for (const k of ['y', 'h']) {
        const d = b[k] - a[k];
        if (Math.abs(d) < 0.3) continue;
        const sg = Math.sign(d);
        if (signo[k] && sg !== signo[k]) vueltas[k]++;
        signo[k] = sg;
      }
      if (lleno) llenos++;
      if (b.o > 0.5 && (b.x < -1 || b.y < zona.arriba - 1 || b.x + b.w > W + 1 || b.y + b.h > zona.abajo + 1)) fuera.push(`${n} en t=${serie[i].t}`);
    }
    if (movDespues > 2) flotan.push(`${n}: se mueve en ${movDespues} muestras después de aterrizar`);
    else if (Math.max(vueltas.y, vueltas.h) >= 2) flotan.push(`${n}: oscila mientras está en pantalla (${Math.max(vueltas.y, vueltas.h)} cambios de sentido)`);
    else if (!aterrizo && llenos * paso >= 0.8) flotan.push(`${n}: nunca aterriza (${(llenos * paso).toFixed(1)} s entero en pantalla sin quedarse quieto 0,3 s)`);
  }
  if (titulos.length) {
    out.push({ clave: 'titulos', titulo: 'Títulos quietos después de aterrizar', estado: flotan.length ? 'alerta' : 'ok', valor: flotan.length, hallazgos: flotan,
               consejo: 'Un título que flota o late en loop es slop cinético: que llegue y se quede.' });
    out.push({ clave: 'cuadro', titulo: 'Títulos dentro del cuadro' + (cfg.alto > cfg.ancho ? ' y de la zona segura' : ''), estado: fuera.length ? 'alerta' : 'ok',
               valor: [...new Set(fuera.map((f) => f.split(' ')[0]))].length, hallazgos: [...new Set(fuera)].slice(0, 6),
               consejo: 'Lo que hay que leer no puede quedar cortado ni debajo de la interfaz de la red.' });
  } else {
    out.push({ clave: 'titulos', titulo: 'Títulos (data-role="titulo")', estado: 'info', valor: 0, detalle: 'marcá los títulos para medir quietud y cuadro' });
  }

  // Legibilidad: tamaño y tiempo en pantalla de lo que hay que leer.
  const minPx = umbralLetra(cfg);
  const leer = [...new Set(muestras.flatMap((m) => m.els.filter((e) => e.leer).map((e) => e.n)))];
  const chicos = [], fugaces = [];
  for (const n of leer) {
    const leibles = muestras.map((m) => m.els.find((x) => x.n === n)).filter((e) => e && visible(e) && e.o > 0.9);
    if (!leibles.length) continue;
    const peor = Math.min(...leibles.map((e) => e.px));
    if (peor < minPx) chicos.push(`${n}: ${peor.toFixed(0)} px (mínimo ${minPx})`);
    const necesita = Math.min(U.lecturaMax, U.lecturaBase + U.lecturaPorCaracter * leibles[0].chars);
    const tiene = leibles.length * paso;
    if (tiene + paso < necesita) fugaces.push(`${n}: ${tiene.toFixed(1)} s en pantalla, necesita ${necesita.toFixed(1)} s`);
  }
  if (leer.length) {
    out.push({ clave: 'letra', titulo: 'Legibilidad: tamaño del texto a leer', estado: chicos.length ? 'alerta' : 'ok', valor: chicos.length, hallazgos: chicos,
               consejo: 'Pensalo en un celular: subí el cuerpo o cortá texto.' });
    out.push({ clave: 'lectura', titulo: 'Legibilidad: tiempo para leer', estado: fugaces.length ? 'alerta' : 'ok', valor: fugaces.length, hallazgos: fugaces,
               consejo: '0,3 s + 0,05 s por carácter con el texto entero y opaco.' });
  }

  // Lectura quieta: un texto entero que se desliza despacio (un push-in lento de cámara, una deriva) tiembla en el
  // render, porque cada cuadro lo vuelve a rasterizar a otra fracción de píxel. Mientras se lee, quieto; entre lecturas,
  // que viaje con decisión.
  const reptan = [];
  for (const n of [...new Set([...leer, ...titulos])]) {
    let racha = 0, peor = 0;
    for (let i = 1; i < muestras.length; i++) {
      const a = muestras[i - 1].els.find((x) => x.n === n), b = muestras[i].els.find((x) => x.n === n);
      const enteros = a && b && visible(a) && visible(b) && a.o > 0.95 && b.o > 0.95;
      const v = enteros ? Math.hypot(b.x - a.x, b.y - a.y, b.w - a.w, b.h - a.h) / paso : 0;
      racha = enteros && v >= 1 && v < U.derivaPxSeg ? racha + 1 : 0;
      peor = Math.max(peor, racha);
    }
    if (peor * paso >= U.derivaTramo) reptan.push(`${n}: ${(peor * paso).toFixed(1)} s deslizándose despacio mientras está entero en pantalla`);
  }
  if (leer.length || titulos.length) {
    out.push({ clave: 'deriva', titulo: 'Lectura quieta: sin texto que repta', estado: reptan.length ? 'alerta' : 'ok', valor: reptan.length, hallazgos: reptan,
               consejo: 'La cámara llega y se queda mientras se lee; el acercamiento lento va entre lecturas o sobre lo que no es texto.' });
  }
  return out;
}

// Huella del proyecto: si no cambió ningún archivo desde el último check (ni la CLI), se reusa el resultado.
export function huella(raiz) {
  const h = crypto.createHash('sha1');
  const fuera = new Set(['render', '.toma', '.principios', 'node_modules', 'refs']);
  const recorrer = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
      if (fuera.has(f.name)) continue;
      const r = path.join(d, f.name);
      if (f.isDirectory()) recorrer(r);
      else { const st = fs.statSync(r); h.update(`${path.relative(raiz, r)}:${st.size}:${st.mtimeMs}\n`); }
    }
  };
  recorrer(raiz);
  for (const f of fs.readdirSync(path.join(SKILL_DIR, 'cli', 'lib'))) h.update(`${f}:${fs.statSync(path.join(SKILL_DIR, 'cli', 'lib', f)).mtimeMs}`);
  return h.digest('hex');
}

export async function comando(argv) {
  const a = args(argv, { rapido: 'bool', paso: 'val', json: 'bool', forzar: 'bool', trabajadores: 'val' });
  const { raiz, cfg } = leerProyecto();
  Object.assign(U, cfg.umbrales || {});
  const paso = Number(a.paso || 0.1);
  const t0 = Date.now();
  const firma = huella(raiz) + (a.rapido ? ':rapido' : '') + `:${paso}`;
  const previo = path.join(raiz, '.toma', 'check.json');

  let chequeos, reusado = false;
  if (!a.forzar && fs.existsSync(previo) && leerJSON(previo).huella === firma) {
    chequeos = leerJSON(previo).chequeos;
    reusado = true;
  } else {
    chequeos = [...chequeosEstaticos(raiz, cfg), ...chequeoAntiSlop(raiz)];
    if (!a.rapido) {
      const [datos, principios] = await Promise.all([sonda(raiz, cfg, paso, { n: a.trabajadores }), chequeoPrincipios(raiz, cfg)]);
      chequeos = chequeos.concat(analizar(cfg, datos, paso), principios);
      escribirJSON(path.join(raiz, '.toma', 'sonda.json'), { huella: firma, paso, ...datos });
    }
    chequeos = aplicarReglas(chequeos, cfg);
    fs.mkdirSync(path.join(raiz, '.toma'), { recursive: true });
    escribirJSON(previo, { huella: firma, chequeos, umbrales: U });
  }
  const alertas = chequeos.filter((c) => c.estado === 'alerta').length;
  if (a.json) {
    console.log(JSON.stringify({ chequeos, reusado }, null, 2));
    return alertas ? 1 : 0;
  }
  imprimirReporte(`toma check · ${cfg.nombre}${a.rapido ? ' (sin sonda)' : ''}${reusado ? ' (sin cambios desde el último: reusado)' : ` · ${((Date.now() - t0) / 1000).toFixed(0)} s`}`, chequeos);
  console.log(alertas ? '\nNo lo muestres todavía: arreglá las alertas y volvé a correr `toma check`.'
                      : '\nPasa. Mirá la planilla (`toma planilla`) y el borrador 360 (`toma render`) antes de pedir el final.');
  return alertas ? 1 : 0;
}
