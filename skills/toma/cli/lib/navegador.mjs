// Servidor estático + Chromium para cargar la composición y moverla a cualquier instante.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { requerirDelProyecto, escribirConfigJs, fallar } from './util.mjs';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
                '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp4': 'video/mp4',
                '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

export function servir(raiz, puerto = 0) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const ruta = path.join(raiz, url === '/' ? 'comp.html' : url);
    if (!ruta.startsWith(raiz) || !fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) {
      res.writeHead(404); res.end('no encontrado'); return;
    }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta).toLowerCase()] || 'application/octet-stream',
                         'Cache-Control': 'no-store' });
    fs.createReadStream(ruta).pipe(res);
  });
  return new Promise((ok) => server.listen(puerto, '127.0.0.1', () => ok(server)));
}

// Abre la composición en Chromium headless. escala = deviceScaleFactor (2 para 4K desde 1080p).
export async function abrir(raiz, cfg, { escala = 1, ancho, alto } = {}) {
  escribirConfigJs(raiz, cfg);
  const { chromium } = requerirDelProyecto(raiz, 'playwright');
  const server = await servir(raiz);
  const { port } = server.address();
  let browser;
  try {
    browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--disable-lcd-text', '--font-render-hinting=none'] });
  } catch (e) {
    server.close();
    fallar(`no pude abrir Chromium (${e.message.split('\n')[0]}). Corré \`npx playwright install chromium\` en el proyecto.`);
  }
  const page = await browser.newPage({ viewport: { width: ancho || cfg.ancho, height: alto || cfg.alto }, deviceScaleFactor: escala });
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/${cfg.comp}?render`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__toma && typeof window.__toma.seek === 'function', null, { timeout: 15000 });
    await page.evaluate(() => window.__toma.listo);
  } catch {
    await cerrar({ browser, server });
    fallar(`la composición no expone window.__toma.seek. Errores en la página: ${errores.join(' | ') || 'ninguno'}`);
  }
  return {
    page, browser, server, errores,
    async seek(t) { await page.evaluate((x) => window.__toma.seek(x), t); },
  };
}

export async function cerrar(s) {
  if (s.browser) await s.browser.close();
  if (s.server) s.server.close();
}
