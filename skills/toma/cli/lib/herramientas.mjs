// toma doctor · toma preview · toma stills · toma beats
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { leerProyecto, escribirJSON, escribirConfigJs, args, fallar, SKILL_DIR, imprimirReporte, requerirDelProyecto, skillHermana } from './util.mjs';
import { servir, abrir, cerrar } from './navegador.mjs';

// ---------------- doctor ----------------
export async function doctor() {
  const chequeos = [];
  const ok = (titulo, valor, detalle) => chequeos.push({ titulo, estado: 'ok', valor, detalle });
  const mal = (titulo, valor, consejo, estado = 'alerta') => chequeos.push({ titulo, estado, valor, consejo });

  const mayor = Number(process.versions.node.split('.')[0]);
  mayor >= 18 ? ok('Node', process.versions.node) : mal('Node', process.versions.node, 'Instalá Node 18 o más nuevo.');

  let raiz = null;
  try { ({ raiz } = leerProyecto()); ok('Proyecto toma', raiz); }
  catch { mal('Proyecto toma', 'no encontrado', 'Corré esto dentro de un proyecto (`toma init <carpeta>`).', 'info'); }

  if (raiz) {
    const req = createRequire(path.join(raiz, 'package.json'));
    for (const p of ['playwright', 'pngjs', 'ffmpeg-static']) {
      try { req.resolve(p); ok(`Paquete ${p}`, 'instalado'); }
      catch { mal(`Paquete ${p}`, 'falta', `npm install (en ${raiz})`); }
    }
    try {
      const { chromium } = req('playwright');
      const b = await chromium.launch();
      ok('Chromium de Playwright', b.version());
      await b.close();
    } catch (e) {
      mal('Chromium de Playwright', 'no arranca', 'npx playwright install chromium');
    }
    try {
      const ff = req('ffmpeg-static');
      const r = spawnSync(ff, ['-version']);
      r.status === 0 ? ok('ffmpeg', String(r.stdout).split('\n')[0].split(' ').slice(0, 3).join(' ')) : mal('ffmpeg', 'no corre', 'reinstalá ffmpeg-static');
    } catch { /* ya reportado arriba */ }
  }

  const py = spawnSync('python3', ['--version']);
  const auditor = skillHermana('anti-slop-motion', 'scripts', 'audit_motion.py');
  if (py.status === 0 && fs.existsSync(auditor)) ok('Auditor anti-slop-motion', 'disponible', 'toma check lo usa');
  else mal('Auditor anti-slop-motion', 'no disponible', 'opcional: instalá la skill anti-slop-motion y python3', 'info');

  const alertas = imprimirReporte('toma doctor', chequeos);
  if (!alertas) console.log('\nTodo listo. Las tipografías se bajan de Google Fonts: el render necesita conexión.');
  return alertas ? 1 : 0;
}

// ---------------- preview ----------------
export async function preview(argv) {
  const a = args(argv, { puerto: 'val' });
  const { raiz, cfg } = leerProyecto();
  escribirConfigJs(raiz, cfg);
  const server = await servir(raiz, Number(a.puerto || 4173));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/${cfg.comp}`;
  console.log(`Vista previa de ${cfg.nombre}:\n  ${base}?play        reproduce en loop\n  ${base}?t=2.5       fija un instante`);
  for (const b of cfg.beats) console.log(`  ${base}?t=${b.t}`.padEnd(50) + `beat "${b.nombre}"`);
  console.log('\nCtrl+C para cortar. toma.json se relee en cada comando, no acá: si cambiás beats, reiniciá.');
  await new Promise(() => {});
}

// ---------------- stills ----------------
export function tiemposPorDefecto(cfg) {
  const ts = [];
  cfg.beats.forEach((b, i) => {
    const fin = i + 1 < cfg.beats.length ? cfg.beats[i + 1].t : cfg.duracion;
    ts.push(+(b.t + Math.min(0.3, (fin - b.t) / 4)).toFixed(2));   // arranque del beat
    ts.push(+(b.t + (fin - b.t) * 0.7).toFixed(2));                // ya aterrizado
  });
  ts.push(+(cfg.duracion - 1 / cfg.fps).toFixed(3));
  return [...new Set(ts)].sort((x, y) => x - y);
}

export async function stills(argv) {
  const a = args(argv, { tiempos: 'val', salida: 'val', columnas: 'val' });
  const { raiz, cfg } = leerProyecto();
  const tiempos = a.tiempos ? a.tiempos.split(',').map(Number) : tiemposPorDefecto(cfg);
  const salida = path.resolve(a.salida || path.join(raiz, '.toma', 'stills.png'));
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  const s = await abrir(raiz, cfg);
  try {
    const capturas = [];
    for (const t of tiempos) {
      await s.seek(t);
      capturas.push((await s.page.screenshot({ type: 'jpeg', quality: 80 })).toString('base64'));
    }
    const cols = Number(a.columnas || Math.min(4, tiempos.length));
    const anchoTile = Math.round(1600 / cols);
    const altoTile = Math.round(anchoTile * cfg.alto / cfg.ancho);
    const filas = Math.ceil(tiempos.length / cols);
    const hoja = await s.browser.newPage({ viewport: { width: cols * anchoTile, height: filas * (altoTile + 28) } });
    const tiles = capturas.map((b64, i) =>
      `<figure><img src="data:image/jpeg;base64,${b64}"><figcaption>t=${tiempos[i]}s</figcaption></figure>`).join('');
    await hoja.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},${anchoTile}px);background:#111}
      figure{margin:0}img{width:${anchoTile}px;height:${altoTile}px;display:block}
      figcaption{font:13px/28px monospace;color:#ddd;padding-left:8px}</style>${tiles}`);
    await hoja.screenshot({ path: salida, fullPage: true });
    console.log(`Hoja de contacto (${tiempos.length} frames: ${tiempos.join(', ')}) → ${salida}`);
  } finally {
    await cerrar(s);
  }
  return 0;
}

// ---------------- capturar ----------------
// Material real para reconstruir UI: capturas nítidas (2x) de una página o de una parte.
export async function capturar(argv) {
  const a = args(argv, { ancho: 'val', alto: 'val', escala: 'val', selector: 'val', salida: 'val', completa: 'bool', esperar: 'val' });
  const url = a._[0];
  if (!url) fallar('uso: toma capturar <url|archivo.html> [--selector ".panel"] [--ancho 1440 --alto 900] [--escala 2] [--completa] [--salida assets/x.png]');
  const { raiz } = leerProyecto();
  const { chromium } = requerirDelProyecto(raiz, 'playwright');
  const destino = url.startsWith('http') ? url : 'file://' + path.resolve(url);
  const nombre = (a.selector || new URL(destino).hostname || path.basename(url)).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'captura';
  const salida = path.resolve(a.salida || path.join(raiz, 'assets', `${nombre}@${a.escala || 2}x.png`));
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: Number(a.ancho || 1440), height: Number(a.alto || 900) }, deviceScaleFactor: Number(a.escala || 2) });
    await page.goto(destino, { waitUntil: 'networkidle' });
    if (a.esperar) await page.waitForTimeout(Number(a.esperar));
    if (a.selector) {
      const el = page.locator(a.selector).first();
      await el.screenshot({ path: salida });
      const caja = await el.boundingBox();
      console.log(`Captura de "${a.selector}" (${Math.round(caja.width)}×${Math.round(caja.height)} css px) → ${salida}`);
    } else {
      await page.screenshot({ path: salida, fullPage: !!a.completa });
      console.log(`Captura de ${destino} → ${salida}`);
    }
    // Los colores y tipografías reales de la página, para que la reconstrucción no invente.
    const estilos = await page.evaluate(() => {
      const cuenta = (prop) => { const m = new Map(); for (const el of document.querySelectorAll('body *')) {
        const v = getComputedStyle(el)[prop]; if (v && v !== 'rgba(0, 0, 0, 0)') m.set(v, (m.get(v) || 0) + 1); }
        return [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([v]) => v); };
      return { fuentes: cuenta('fontFamily'), colores: cuenta('color'), fondos: cuenta('backgroundColor') };
    });
    console.log(`  tipografías: ${estilos.fuentes.join(' · ')}\n  colores: ${estilos.colores.join(' · ')}\n  fondos: ${estilos.fondos.join(' · ')}`);
  } finally {
    await browser.close();
  }
  return 0;
}

// ---------------- beats ----------------
export async function beats(argv) {
  const a = args(argv, { bpm: 'val', cada: 'val', offset: 'val', aplicar: 'bool' });
  if (!a.bpm) fallar('uso: toma beats --bpm 120 [--cada 4] [--offset 0] [--aplicar]');
  const { raiz, cfg } = leerProyecto();
  const bpm = Number(a.bpm), cada = Number(a.cada || 4), offset = Number(a.offset || 0);
  // Cada golpe se calcula desde su índice: sumar duraciones acumula deriva.
  const golpes = [];
  for (let i = 0; ; i++) {
    const t = offset + (i * 60) / bpm;
    if (t >= cfg.duracion) break;
    golpes.push({ i, t, frame: Math.round(t * cfg.fps) });
  }
  console.log(`${bpm} BPM a ${cfg.fps} fps → ${(cfg.fps * 60 / bpm).toFixed(3)} frames por golpe. Pico de SFX: frame + 1.\n`);
  console.log('golpe  frame  segundos');
  for (const g of golpes) console.log(`${String(g.i).padStart(5)}  ${String(g.frame).padStart(5)}  ${g.t.toFixed(3).padStart(8)}${g.i % cada === 0 ? '   ← compás' : ''}`);
  if (a.aplicar) {
    const nombres = cfg.beats.map((b) => b.nombre);
    const nuevos = golpes.filter((g) => g.i % cada === 0).map((g, k) => ({ t: +(g.frame / cfg.fps).toFixed(4), nombre: nombres[k] || `b${k + 1}` }));
    cfg.beats = nuevos;
    cfg.bpm = bpm;
    escribirJSON(path.join(raiz, 'toma.json'), cfg);
    console.log(`\ntoma.json: ${nuevos.length} beats alineados a cada ${cada} golpes. Variá luego cuáles usás: todos iguales es cadencia de metrónomo.`);
  }
  return 0;
}
