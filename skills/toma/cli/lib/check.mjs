// toma check: la puerta antes de mostrar un corte. Lo que antes eran reglas escritas, acá se mide.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, escribirJSON, args, imprimirReporte, SKILL_DIR, contraste } from './util.mjs';
import { abrir, cerrar } from './navegador.mjs';
import { catalogo } from './look.mjs';
import { medir } from './sonido.mjs';

// Umbrales en un solo lugar.
export const U = {
  cadenciaCV: 0.25,          // los beats no pueden durar todos lo mismo
  quietudFraccion: 0.2,      // al menos 20 % de los frames sin movimiento
  quietudTramo: 0.8,         // y un tramo quieto de 0.8 s o más
  difQuieto: 0.5,            // diferencia media (0–255) por debajo de la cual un frame se considera quieto
  continuidad: 0.6,          // fracción de cortes entre beats donde algo visible pasa de un lado al otro
  ventanaCorte: 0.25,        // segundos a cada lado del corte para buscar lo que lo cruza
  movimientoPx: 0.75,        // desplazamiento mínimo para contar como movimiento
  lecturaBase: 0.3, lecturaPorCaracter: 0.05, lecturaMax: 4,  // tiempo mínimo en pantalla para leer
};

function umbralLetra(cfg) {
  // Pensado para verse en un celular: vertical y cuadrado piden letra más grande relativa al ancho.
  return cfg.ancho >= cfg.alto ? Math.round(cfg.alto * 0.026) : Math.round(cfg.ancho * 0.04);
}

function zonaSegura(cfg) {
  // En vertical, las redes tapan arriba y abajo con su interfaz.
  return cfg.alto > cfg.ancho ? { arriba: cfg.alto * 0.13, abajo: cfg.alto * 0.82 } : { arriba: 0, abajo: cfg.alto };
}

// ---------------- chequeos estáticos ----------------
function chequeosEstaticos(raiz, cfg) {
  const out = [];
  const design = path.join(raiz, 'DESIGN.md');
  if (!fs.existsSync(design)) {
    out.push({ titulo: 'DESIGN.md', estado: 'alerta', valor: 'no existe', consejo: 'Creá el proyecto con `toma init` o escribilo antes de animar.' });
  } else {
    const md = fs.readFileSync(design, 'utf8');
    const lineas = md.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /<completar/.test(l));
    out.push({ titulo: 'DESIGN.md sin decisiones pendientes', estado: lineas.length ? 'alerta' : 'ok', valor: `${lineas.length} pendientes`,
               hallazgos: lineas.map(([n, l]) => `L${n}: ${l.trim().slice(0, 90)}`),
               consejo: 'Cada <completar> es una decisión: tomala y escribila, o borrá la línea si no aplica.' });
  }

  const comp = fs.readFileSync(path.join(raiz, cfg.comp), 'utf8');
  const sinComentarios = comp.replace(/<!--[\s\S]*?-->/g, '');
  const plantilla = (sinComentarios.match(/<[^>]*\sdata-plantilla[\s>=]/g) || []).length;
  out.push({ titulo: 'Restos de la plantilla de ejemplo', estado: plantilla ? 'alerta' : 'ok', valor: plantilla,
             consejo: 'Reemplazá los elementos con data-plantilla por los del concepto elegido; no copies el ejemplo.' });

  const tracks = (sinComentarios.match(/\sdata-track=/g) || []).length;
  out.push({ titulo: 'Elementos medibles (data-track)', estado: tracks ? 'ok' : 'alerta', valor: tracks,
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
  out.push({ titulo: 'Contrato f(t): sin azar, timers ni animaciones CSS', estado: hallazgos.length ? 'alerta' : 'ok',
             valor: hallazgos.length, hallazgos, consejo: 'seek(t) tiene que dejar la escena igual siempre que se llame con el mismo t.' });

  // Look: tipografías por defecto y contraste.
  const defaults = catalogo().tipografias_por_defecto;
  const css = fs.existsSync(path.join(raiz, 'look.css')) ? fs.readFileSync(path.join(raiz, 'look.css'), 'utf8') : '';
  const usadas = defaults.filter((f) => new RegExp(`['"]${f}['"]|family=${f.replace(/ /g, '\\+')}[:&]`).test(css + comp));
  out.push({ titulo: 'Tipografías por defecto', estado: usadas.length ? 'alerta' : 'ok', valor: usadas.join(', ') || 'ninguna',
             consejo: 'Si el brief no las pide, `toma look sortear` o `toma look listar`.' });
  if (cfg.look?.colores) {
    const c = cfg.look.colores;
    const kt = contraste(c.tinta, c.fondo), ka = contraste(c.acento, c.fondo);
    const bien = kt >= 4.5 && ka >= 2;
    out.push({ titulo: 'Contraste del look', estado: bien ? 'ok' : 'alerta', valor: `tinta ${kt.toFixed(1)}:1, acento ${ka.toFixed(1)}:1`,
               consejo: 'Tinta sobre fondo ≥ 4,5:1; el acento tiene que distinguirse del fondo.' });
  }

  // Sonido: si hay mezcla, su loudness; si hay música cruda sin mezclar, avisar.
  if (cfg.mezcla && fs.existsSync(path.join(raiz, cfg.mezcla))) {
    try {
      const m = medir(requerirDelProyecto(raiz, 'ffmpeg-static'), path.join(raiz, cfg.mezcla));
      const bien = m.lufs !== null && Math.abs(m.lufs + 14) <= 1 && m.true_peak <= -0.7;
      out.push({ titulo: 'Mezcla: loudness y true peak', estado: bien ? 'ok' : 'alerta', valor: `${m.lufs} LUFS, ${m.true_peak} dBFS`,
                 consejo: 'Volvé a correr `toma sonido` (normaliza a -14 LUFS, pico ≤ -1).' });
    } catch { /* sin ffmpeg: lo reporta doctor */ }
  } else if (cfg.audio) {
    out.push({ titulo: 'Mezcla', estado: 'info', valor: 'música sin mezclar', detalle: '`toma sonido` suma efectos y normaliza el nivel' });
  }

  // Cadencia: duración de cada beat.
  const largos = cfg.beats.map((b, i) => (i + 1 < cfg.beats.length ? cfg.beats[i + 1].t : cfg.duracion) - b.t);
  if (largos.length >= 3) {
    const media = largos.reduce((x, y) => x + y) / largos.length;
    const cv = Math.sqrt(largos.reduce((s, x) => s + (x - media) ** 2, 0) / largos.length) / media;
    out.push({ titulo: 'Cadencia: variación del largo de los beats', estado: cv >= U.cadenciaCV ? 'ok' : 'alerta', valor: `CV ${cv.toFixed(2)}`,
               detalle: `objetivo ≥ ${U.cadenciaCV}; largos ${largos.map((x) => x.toFixed(1)).join(', ')} s`,
               consejo: 'Beats del mismo largo se leen como diapositivas. Alargá uno, cortá otro.' });
  } else {
    out.push({ titulo: 'Cadencia: variación del largo de los beats', estado: 'info', valor: `${largos.length} beats`, detalle: 'con menos de 3 beats no se evalúa' });
  }
  return out;
}

// ---------------- anti-slop-motion (si está instalada) ----------------
function chequeoAntiSlop(raiz) {
  const auditor = path.join(SKILL_DIR, '..', 'anti-slop-motion', 'scripts', 'audit_motion.py');
  if (!fs.existsSync(auditor)) return [{ titulo: 'Auditor anti-slop-motion', estado: 'info', valor: 'no instalado' }];
  const r = spawnSync('python3', [auditor, 'scan', raiz, '--json'], { encoding: 'utf8' });
  if (r.status !== 0 && !r.stdout) return [{ titulo: 'Auditor anti-slop-motion', estado: 'info', valor: 'no se pudo correr', detalle: (r.stderr || '').slice(0, 120) }];
  const rep = JSON.parse(r.stdout);
  return rep.chequeos.filter((c) => c.clave !== 'design').map((c) => ({
    titulo: `anti-slop · ${c.titulo}`, estado: c.estado, valor: c.valor, detalle: c.detalle, consejo: c.consejo,
    hallazgos: (c.hallazgos || []).map((h) => `${h.archivo}:${h.linea}  ${h.match}`),
  }));
}

// ---------------- principios-animacion (si está instalada) ----------------
// Mide los 12 principios cuadro a cuadro sobre lo mismo que se renderiza (window.__toma.seek).
function chequeoPrincipios(raiz, cfg) {
  const medidor = path.join(SKILL_DIR, '..', 'principios-animacion', 'scripts', 'principios.mjs');
  if (!fs.existsSync(medidor)) return [{ titulo: 'Principios de animación', estado: 'info', valor: 'skill principios-animacion no instalada' }];
  const fps = Math.min(30, cfg.fps);
  const r = spawnSync(process.execPath, [medidor, 'medir', raiz, '--json', '--registro', 'motion', '--fps', String(fps)],
                      { cwd: raiz, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  let rep;
  try { rep = JSON.parse(r.stdout); } catch {
    return [{ titulo: 'Principios de animación', estado: 'info', valor: 'no se pudo medir', detalle: (r.stderr || r.stdout || '').trim().slice(0, 160) }];
  }
  return rep.chequeos.map((c) => ({ ...c, titulo: `principios · ${c.titulo}`, consejo: c.consejo && c.fuente ? `${c.consejo} (${c.fuente})` : c.consejo }))
    .concat(rep.grafico ? [{ titulo: 'principios · gráfico de espaciado', estado: 'info', valor: path.relative(raiz, rep.grafico) }] : []);
}

// ---------------- sonda en tiempo de ejecución ----------------
async function sonda(raiz, cfg, paso) {
  const { PNG } = requerirDelProyecto(raiz, 'pngjs');
  const s = await abrir(raiz, cfg);
  const muestras = [];
  let previo = null;
  try {
    for (let t = 0; t <= cfg.duracion - 1e-6; t += paso) {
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
      const png = PNG.sync.read(await s.page.screenshot({ type: 'png' }));
      let dif = null;
      if (previo) {
        let suma = 0, n = 0;
        for (let p = 0; p < png.data.length; p += 4 * 7) { suma += Math.abs(png.data[p] - previo[p]) + Math.abs(png.data[p + 1] - previo[p + 1]) + Math.abs(png.data[p + 2] - previo[p + 2]); n += 3; }
        dif = suma / n;
      }
      previo = png.data;
      muestras.push({ t: +t.toFixed(3), dif, els });
    }
  } finally {
    await cerrar(s);
  }
  return { muestras, errores: s.errores };
}

function analizar(cfg, { muestras, errores }, paso) {
  const out = [];
  const W = cfg.ancho, H = cfg.alto;
  const visible = (e) => e.o > 0.05 && e.w > 0 && e.h > 0 && e.x < W && e.y < H && e.x + e.w > 0 && e.y + e.h > 0;
  const en = (t) => muestras.reduce((m, s) => (Math.abs(s.t - t) < Math.abs(m.t - t) ? s : m));
  const mov = (a, b) => Math.abs(a.x - b.x) > U.movimientoPx || Math.abs(a.y - b.y) > U.movimientoPx ||
    Math.abs(a.w - b.w) > U.movimientoPx || Math.abs(a.h - b.h) > U.movimientoPx || Math.abs(a.o - b.o) > 0.02;

  out.push({ titulo: 'Errores en la consola de la página', estado: errores.length ? 'alerta' : 'ok', valor: errores.length,
             hallazgos: errores.slice(0, 5), consejo: 'Un error a mitad de la pieza deja frames congelados o vacíos.' });

  // Quietud medida en píxeles.
  const difs = muestras.filter((m) => m.dif !== null);
  const quietos = difs.map((m) => m.dif < U.difQuieto);
  let mejor = 0, racha = 0;
  for (const q of quietos) { racha = q ? racha + 1 : 0; mejor = Math.max(mejor, racha); }
  const frac = quietos.filter(Boolean).length / Math.max(1, quietos.length);
  const tramo = mejor * paso;
  out.push({ titulo: 'Quietud: frames sin movimiento', estado: frac >= U.quietudFraccion && tramo >= U.quietudTramo ? 'ok' : 'alerta',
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
    out.push({ titulo: 'Continuidad: cortes con algo que pasa al beat siguiente', estado: score >= U.continuidad ? 'ok' : 'alerta',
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
    out.push({ titulo: 'Títulos quietos después de aterrizar', estado: flotan.length ? 'alerta' : 'ok', valor: flotan.length, hallazgos: flotan,
               consejo: 'Un título que flota o late en loop es slop cinético: que llegue y se quede.' });
    out.push({ titulo: 'Títulos dentro del cuadro' + (cfg.alto > cfg.ancho ? ' y de la zona segura' : ''), estado: fuera.length ? 'alerta' : 'ok',
               valor: [...new Set(fuera.map((f) => f.split(' ')[0]))].length, hallazgos: [...new Set(fuera)].slice(0, 6),
               consejo: 'Lo que hay que leer no puede quedar cortado ni debajo de la interfaz de la red.' });
  } else {
    out.push({ titulo: 'Títulos (data-role="titulo")', estado: 'info', valor: 0, detalle: 'marcá los títulos para medir quietud y cuadro' });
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
    out.push({ titulo: 'Legibilidad: tamaño del texto a leer', estado: chicos.length ? 'alerta' : 'ok', valor: chicos.length, hallazgos: chicos,
               consejo: 'Pensalo en un celular: subí el cuerpo o cortá texto.' });
    out.push({ titulo: 'Legibilidad: tiempo para leer', estado: fugaces.length ? 'alerta' : 'ok', valor: fugaces.length, hallazgos: fugaces,
               consejo: '0,3 s + 0,05 s por carácter con el texto entero y opaco.' });
  }
  return out;
}

export async function comando(argv) {
  const a = args(argv, { rapido: 'bool', paso: 'val', json: 'bool' });
  const { raiz, cfg } = leerProyecto();
  const paso = Number(a.paso || 0.1);
  let chequeos = [...chequeosEstaticos(raiz, cfg), ...chequeoAntiSlop(raiz)];
  let datos = null;
  if (!a.rapido) {
    datos = await sonda(raiz, cfg, paso);
    chequeos = chequeos.concat(analizar(cfg, datos, paso), chequeoPrincipios(raiz, cfg));
  }
  fs.mkdirSync(path.join(raiz, '.toma'), { recursive: true });
  escribirJSON(path.join(raiz, '.toma', 'check.json'), { chequeos, umbrales: U });
  if (datos) escribirJSON(path.join(raiz, '.toma', 'sonda.json'), datos);
  if (a.json) {
    console.log(JSON.stringify({ chequeos }, null, 2));
    return chequeos.some((c) => c.estado === 'alerta') ? 1 : 0;
  }
  const alertas = imprimirReporte(`toma check · ${cfg.nombre}${a.rapido ? ' (sin sonda)' : ''}`, chequeos);
  console.log(alertas ? '\nNo lo muestres todavía: arreglá las alertas y volvé a correr `toma check`.'
                      : '\nPasa. Mirá `toma stills` y un borrador (`toma render`) antes de darlo por bueno.');
  return alertas ? 1 : 0;
}
