// toma planilla: todas las escenas de la pieza en una sola imagen, antes de renderizar.
//
// Las escenas no se eligen por reloj sino por lo que pasa en pantalla: de la sonda (la misma de `toma check`) salen los
// tramos quietos, y de cada uno se toma el último instante, cuando todo ya aterrizó. Un tramo de movimiento largo
// suma cuadros intermedios, cada beat tiene al menos uno, y si sobran se quedan los que más cambian respecto del
// anterior. Si la sonda de check está al día, se reusa y la planilla sale en segundos.
import fs from 'node:fs';
import path from 'node:path';
import { leerProyecto, args, leerJSON, requerirDelProyecto } from './util.mjs';
import { abrir, cerrar } from './navegador.mjs';
import { sonda, huella, U } from './check.mjs';

const PASO = 0.1;

export function escenas(cfg, muestras, { max = 30 } = {}) {
  const quieto = (m) => m.dif !== null && m.dif < U.difQuieto * 2;
  const cands = [];
  // 1 · El final de cada tramo quieto de 0,2 s o más: lo que el espectador ve asentado.
  let ini = null;
  for (let i = 0; i <= muestras.length; i++) {
    const q = i < muestras.length && quieto(muestras[i]);
    if (q && ini === null) ini = i;
    if (!q && ini !== null) {
      if (i - ini >= 2) cands.push(muestras[i - 1].t);
      ini = null;
    }
  }
  // 2 · Tramos de movimiento de más de 1,5 s sin una pausa: un cuadro cada 1,5 s.
  let ultimo = 0;
  for (const t of [...cands, cfg.duracion].sort((x, y) => x - y)) {
    for (let x = ultimo + 1.5; x < t - 0.75; x += 1.5) cands.push(+x.toFixed(2));
    ultimo = t;
  }
  // 3 · Cada beat, al menos uno: si no tiene, su instante al 80 %.
  cfg.beats.forEach((b, i) => {
    const fin = i + 1 < cfg.beats.length ? cfg.beats[i + 1].t : cfg.duracion;
    if (!cands.some((t) => t >= b.t && t < fin)) cands.push(+(b.t + (fin - b.t) * 0.8).toFixed(2));
  });
  cands.push(+(cfg.duracion - 0.05).toFixed(2));
  let ts = [...new Set(cands.map((t) => +Math.min(cfg.duracion - 0.04, Math.max(0, t)).toFixed(2)))].sort((x, y) => x - y);

  // Cuánto cambió la imagen entre dos candidatos: la suma de diferencias de la sonda en el medio.
  const cambio = (a, b) => muestras.filter((m) => m.t > a && m.t <= b && m.dif !== null).reduce((s, m) => s + m.dif, 0);
  // Dos candidatos casi iguales son la misma escena.
  ts = ts.filter((t, i) => i === 0 || cambio(ts[i - 1], t) > U.difQuieto * 4);
  while (ts.length > max) {
    let peor = 1, menor = Infinity;
    for (let i = 1; i < ts.length - 1; i++) { const c = cambio(ts[i - 1], ts[i]); if (c < menor) { menor = c; peor = i; } }
    ts.splice(peor, 1);
  }
  return ts;
}

export async function comando(argv) {
  const a = args(argv, { tiempos: 'val', salida: 'val', columnas: 'val', max: 'val', ancho: 'val' });
  const { raiz, cfg } = leerProyecto();
  const salida = path.resolve(a.salida || path.join(raiz, '.toma', 'planilla.png'));
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  const t0 = Date.now();

  let tiempos;
  if (a.tiempos) tiempos = a.tiempos.split(',').map(Number);
  else {
    const firma = huella(raiz) + `:${PASO}`;
    const guardada = path.join(raiz, '.toma', 'sonda.json');
    let muestras;
    if (fs.existsSync(guardada) && leerJSON(guardada).huella === firma) muestras = leerJSON(guardada).muestras;
    else {
      const d = await sonda(raiz, cfg, PASO);
      fs.writeFileSync(guardada, JSON.stringify({ huella: firma, paso: PASO, ...d }));
      muestras = d.muestras;
    }
    tiempos = escenas(cfg, muestras, { max: Math.round(Number(a.max || 30) * 1.6) });
  }

  // Cada escena se captura directo al tamaño de la miniatura.
  const cols = Number(a.columnas || Math.min(6, tiempos.length));
  const anchoTile = Number(a.ancho || 300);
  const escala = anchoTile / cfg.ancho;
  const altoTile = Math.round(cfg.alto * escala);
  const s = await abrir(raiz, cfg, { escala });
  try {
    // Se captura cada candidata y se descartan las que se ven casi igual a la anterior que quedó (una cámara que se
    // acerca despacio nunca está quieta para la sonda, pero en la planilla es la misma escena).
    const { PNG } = requerirDelProyecto(raiz, 'pngjs');
    const dif = (x, y) => { let sm = 0, n = 0; for (let p = 0; p < x.length; p += 4 * 5) { sm += Math.abs(x[p] - y[p]) + Math.abs(x[p + 1] - y[p + 1]) + Math.abs(x[p + 2] - y[p + 2]); n += 3; } return sm / n; };
    let tomadas = [];
    for (const t of tiempos) {
      await s.seek(t);
      const png = await s.captura();
      const px = PNG.sync.read(png).data;
      const prev = tomadas.at(-1);
      const d = prev ? dif(px, prev.px) : Infinity;
      if (d < 4) continue;
      tomadas.push({ t, png, px, d });
    }
    const max = a.tiempos ? Infinity : Number(a.max || 30);
    while (tomadas.length > max) {
      let peor = 1;
      for (let i = 2; i < tomadas.length - 1; i++) if (tomadas[i].d < tomadas[peor].d) peor = i;
      tomadas.splice(peor, 1);
      if (tomadas[peor]) tomadas[peor].d = dif(tomadas[peor].px, tomadas[peor - 1].px);
    }
    tiempos = tomadas.map((x) => x.t);
    const tiles = tomadas.map(({ t, png }) => {
      const beat = [...cfg.beats].reverse().find((b) => b.t <= t + 1e-6);
      return `<figure><img src="data:image/png;base64,${png.toString('base64')}"><figcaption>${t.toFixed(1)} s${beat ? ' · ' + beat.nombre : ''}</figcaption></figure>`;
    });
    const cols2 = Math.min(cols, tiempos.length);
    const filas = Math.ceil(tiempos.length / cols2);
    const hoja = await s.browser.newPage({ viewport: { width: cols2 * anchoTile, height: filas * altoTile } });
    await hoja.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols2},${anchoTile}px);background:#fff}
      figure{margin:0;position:relative}img{width:${anchoTile}px;height:${altoTile}px;display:block}
      figcaption{position:absolute;left:6px;top:6px;font:600 11px/1 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.45);padding:3px 5px;border-radius:3px}</style>${tiles.join('')}`);
    await hoja.screenshot({ path: salida, fullPage: true });
  } finally {
    await cerrar(s);
  }
  console.log(`Planilla: ${tiempos.length} escenas en ${((Date.now() - t0) / 1000).toFixed(0)} s → ${salida}`);
  console.log('Mirala antes de renderizar: si una escena no se entiende quieta, tampoco se va a entender en movimiento.');
  return 0;
}
