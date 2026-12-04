// Muestreo cuadro a cuadro de una animación web: abre la página, toma el control del reloj y
// guarda, por elemento, posición, tamaño, escala, rotación y opacidad en cada t = k/fps.
//
// Controla el tiempo de cuatro formas, en este orden:
//   1. window.__toma = { duracion, seek(t), listo }   (proyectos de toma y cualquiera que lo imite)
//   2. window.__seek(t) + window.__duracion
//   3. GSAP: gsap.globalTimeline
//   4. Web Animations: document.getAnimations() (cubre animaciones y transiciones de CSS)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

export function cargarPlaywright(desde) {
  const lugares = [desde, process.cwd(), path.dirname(new URL(import.meta.url).pathname)];
  for (const l of lugares) {
    try { return createRequire(path.join(l, 'x.js'))('playwright'); } catch { /* sigue buscando */ }
  }
  const e = new Error('No encuentro Playwright. En la carpeta del proyecto corré:\n  npm i -D playwright && npx playwright install chromium');
  e.sinPlaywright = true;
  throw e;
}

function servir(raiz) {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const archivo = path.join(raiz, path.normalize(ruta).replace(/^([/\\])+/, ''));
      if (!archivo.startsWith(raiz) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(archivo).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

// objetivo: archivo .html, carpeta (busca comp.html o index.html) o URL http(s).
export function resolverObjetivo(objetivo) {
  if (/^https?:\/\//.test(objetivo)) return { url: objetivo, raiz: process.cwd() };
  let archivo = path.resolve(objetivo);
  if (fs.existsSync(archivo) && fs.statSync(archivo).isDirectory()) {
    const cand = ['comp.html', 'index.html'].map((f) => path.join(archivo, f)).find((f) => fs.existsSync(f));
    if (!cand) throw new Error(`no hay comp.html ni index.html en ${archivo}`);
    archivo = cand;
  }
  if (!fs.existsSync(archivo)) throw new Error(`no existe ${archivo}`);
  return { archivo, raiz: path.dirname(archivo) };
}

export async function muestrear(objetivo, { fps = 30, sel, desde = 0, hasta, ancho, alto } = {}) {
  const obj = resolverObjetivo(objetivo);
  const { chromium } = cargarPlaywright(obj.raiz);
  let srv = null, url = obj.url;
  if (!url) {
    srv = await servir(obj.raiz);
    url = `http://127.0.0.1:${srv.address().port}/${encodeURIComponent(path.basename(obj.archivo))}`;
  }
  // El tamaño del viewport: el de toma.json si existe, si no 1920×1080.
  let vw = ancho, vh = alto;
  const tomaJson = obj.raiz && path.join(obj.raiz, 'toma.json');
  if ((!vw || !vh) && tomaJson && fs.existsSync(tomaJson)) {
    const c = JSON.parse(fs.readFileSync(tomaJson, 'utf8'));
    vw ||= c.ancho; vh ||= c.alto;
  }
  vw ||= 1920; vh ||= 1080;

  let navegador;
  try {
    navegador = await chromium.launch();
  } catch (e) {
    srv?.close();
    throw new Error(`Chromium no arranca (${e.message.split('\n')[0]}). Corré: npx playwright install chromium`);
  }
  const errores = [];
  try {
    const page = await navegador.newPage({ viewport: { width: vw, height: vh } });
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts && document.fonts.ready);

    const info = await page.evaluate(async () => {
      if (window.__toma) { await window.__toma.listo; return { modo: 'toma', duracion: window.__toma.duracion }; }
      if (typeof window.__seek === 'function') return { modo: 'seek', duracion: window.__duracion ?? null };
      if (window.gsap) { window.gsap.globalTimeline.pause(); return { modo: 'gsap', duracion: window.gsap.globalTimeline.duration() }; }
      const anims = document.getAnimations();
      anims.forEach((a) => a.pause());
      const fin = Math.max(0, ...anims.map((a) => a.effect.getComputedTiming().endTime).filter((x) => Number.isFinite(x)));
      return { modo: 'waapi', duracion: anims.length ? fin / 1000 : null, animaciones: anims.length,
               infinitas: anims.filter((a) => !Number.isFinite(a.effect.getComputedTiming().endTime)).length };
    });
    const fin = hasta ?? info.duracion ?? null;
    if (!fin) throw new Error('No sé cuánto dura la animación: pasá --hasta <segundos>. (En toma sale de toma.json; con Web Animations, de las animaciones finitas).');

    // Elementos a seguir.
    const nombres = await page.evaluate((sel) => {
      let els = sel ? [...document.querySelectorAll(sel)] : [...document.querySelectorAll('[data-anim], [data-track]')];
      if (!els.length && !sel) els = [...new Set(document.getAnimations().map((a) => a.effect && a.effect.target).filter(Boolean))];
      const vistos = new Map();
      window.__pa_els = els;
      return els.map((el, i) => {
        let n = el.dataset.anim || el.dataset.track || el.id ||
          (el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : ''));
        const k = vistos.get(n) || 0; vistos.set(n, k + 1);
        return k ? `${n}#${k + 1}` : n;
      });
    }, sel || null);
    if (!nombres.length) throw new Error('No hay elementos para medir. Marcalos con data-anim="nombre" o pasá --sel "<selector>".');

    const muestras = [];
    const paso = 1 / fps;
    const ts = [];
    for (let i = 0, t = desde; t <= fin + 1e-9; i++, t = desde + i * paso) ts.push(t);
    // Con un reloj propio (toma o __seek), leer cajas y estilos ya fuerza el layout: no hace falta esperar un
    // cuadro de pantalla, y se miden muchos instantes por llamada. GSAP y Web Animations sí esperan el cuadro.
    const lote = info.modo === 'toma' || info.modo === 'seek' ? 60 : 1;
    for (let i = 0; i < ts.length; i += lote) {
      const filas = await page.evaluate(async ({ tiempos, modo }) => {
        const out = [];
        for (const t of tiempos) {
        if (modo === 'toma') await window.__toma.seek(t);
        else if (modo === 'seek') await window.__seek(t);
        else if (modo === 'gsap') window.gsap.globalTimeline.seek(t, false);
        else document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t * 1000; });
        if (modo !== 'toma' && modo !== 'seek') await new Promise((r) => requestAnimationFrame(() => r()));
        out.push(window.__pa_els.map((el) => {
          let o = 1;
          for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.visibility === 'hidden') { o = 0; break; }
            o *= parseFloat(cs.opacity);
          }
          const r = el.getBoundingClientRect();
          const m = new DOMMatrixReadOnly(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform);
          const sx = Math.hypot(m.a, m.b) || 0;
          const det = m.a * m.d - m.b * m.c;
          return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height,
                   bw: el.offsetWidth || r.width, bh: el.offsetHeight || r.height,
                   sx, sy: sx ? det / sx : 0, rot: Math.atan2(m.b, m.a) * 180 / Math.PI, o };
        }));
        }
        return out;
      }, { tiempos: ts.slice(i, i + lote), modo: info.modo });
      filas.forEach((fila, k) => muestras.push({ t: +ts[i + k].toFixed(5), els: fila }));
    }
    return { modo: info.modo, info, fps, desde, hasta: fin, ancho: vw, alto: vh, nombres, muestras, errores };
  } finally {
    await navegador.close();
    srv?.close();
  }
}

// Renderiza un SVG a PNG con el mismo Chromium (para los gráficos de espaciado).
export async function svgAPng(svg, ancho, alto, salida, desde) {
  const { chromium } = cargarPlaywright(desde);
  const nav = await chromium.launch();
  try {
    const page = await nav.newPage({ viewport: { width: ancho, height: alto } });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#fbfaf7">${svg}</body></html>`);
    await page.screenshot({ path: salida });
  } finally {
    await nav.close();
  }
}
