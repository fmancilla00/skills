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
  const base = ['--force-color-profile=srgb', '--disable-lcd-text', '--font-render-hinting=none'];
  // Chromium completo con la placa de video: el headless shell dibuja el WebGL con SwiftShader (CPU), ~5× más lento.
  const gpu = ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
               ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : ['--use-angle=gl'])];
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chromium', args: [...base, ...gpu] });
  } catch {
    try {
      browser = await chromium.launch({ args: base });
    } catch (e) {
      server.close();
      fallar(`no pude abrir Chromium (${e.message.split('\n')[0]}). Corré \`npx playwright install chromium\` en el proyecto.`);
    }
  }
  const page = await browser.newPage({ viewport: { width: ancho || cfg.ancho, height: alto || cfg.alto }, deviceScaleFactor: escala });
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  // "Failed to load resource" no dice qué falta: el 404 se anota con su ruta desde la respuesta.
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errores.push(m.text()); });
  // Lo que la composición pide con ?opcional puede no existir todavía (una voz sin generar): ese 404 no es un error.
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && !u.searchParams.has('opcional')) errores.push(`${r.status()} ${decodeURIComponent(u.pathname)}`);
  });
  await page.goto(`http://127.0.0.1:${port}/${cfg.comp}?render`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__toma && typeof window.__toma.seek === 'function', null, { timeout: 15000 });
    await page.evaluate(() => window.__toma.listo);
  } catch {
    await cerrar({ browser, server });
    fallar(`la composición no expone window.__toma.seek. Errores en la página: ${errores.join(' | ') || 'ninguno'}`);
  }
  const cdp = await page.context().newCDPSession(page);
  // CDP captura en px CSS e ignora deviceScaleFactor: la escala va en el clip.
  const clip = escala === 1 ? undefined : { x: 0, y: 0, width: ancho || cfg.ancho, height: alto || cfg.alto, scale: escala };
  return {
    page, browser, server, errores,
    async seek(t) { await page.evaluate((x) => window.__toma.seek(x), t); },
    // PNG por CDP con compresión rápida: mismos píxeles que page.screenshot, sin el costo de comprimir fuerte.
    async captura() {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip && { clip }) });
      return Buffer.from(data, 'base64');
    },
  };
}

export async function cerrar(s) {
  if (s.browser) await s.browser.close();
  if (s.server) s.server.close();
}
