// Utilidades compartidas por los comandos de toma.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const CLI_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const SKILL_DIR = path.dirname(CLI_DIR);
export const KIT_DIR = path.join(SKILL_DIR, 'kit');

// Otra skill instalada junto a toma (principios-animacion, anti-slop-motion). skills.sh puede instalar toma
// como enlace a .agents/skills/, así que la hermana no siempre está en SKILL_DIR/..: se busca también en las
// carpetas de skills del proyecto (subiendo desde donde se corre) y en las del usuario.
export function skillHermana(nombre, ...resto) {
  const candidatas = [path.join(SKILL_DIR, '..', nombre)];
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    candidatas.push(path.join(d, '.claude', 'skills', nombre), path.join(d, '.agents', 'skills', nombre));
    if (path.dirname(d) === d) break;
  }
  const casa = process.env.HOME || process.env.USERPROFILE;
  if (casa) candidatas.push(path.join(casa, '.claude', 'skills', nombre), path.join(casa, '.agents', 'skills', nombre));
  const hallada = candidatas.map((c) => path.join(c, ...resto)).find((c) => fs.existsSync(c));
  return hallada || path.join(candidatas[0], ...resto);
}
export const TOMA_MJS = path.join(CLI_DIR, 'toma.mjs');

export const FORMATOS = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350] };

export class ErrorToma extends Error {}

export function fallar(msg) {
  throw new ErrorToma(msg);
}

export function leerJSON(ruta) {
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

export function escribirJSON(ruta, datos) {
  fs.writeFileSync(ruta, JSON.stringify(datos, null, 2) + '\n');
}

// Busca toma.json desde `desde` hacia arriba.
export function raizProyecto(desde = process.cwd()) {
  let d = path.resolve(desde);
  for (;;) {
    if (fs.existsSync(path.join(d, 'toma.json'))) return d;
    const padre = path.dirname(d);
    if (padre === d) fallar('no hay un toma.json acá ni más arriba. Creá un proyecto con `toma init <carpeta>`.');
    d = padre;
  }
}

export function leerProyecto(desde) {
  const raiz = raizProyecto(desde);
  const cfg = leerJSON(path.join(raiz, 'toma.json'));
  validarConfig(cfg);
  return { raiz, cfg };
}

export function validarConfig(cfg) {
  for (const k of ['nombre', 'ancho', 'alto', 'fps', 'duracion', 'beats', 'comp']) {
    if (cfg[k] === undefined) fallar(`toma.json: falta "${k}"`);
  }
  if (!Array.isArray(cfg.beats) || cfg.beats.length === 0) fallar('toma.json: "beats" tiene que tener al menos un beat');
  let previo = -1;
  for (const b of cfg.beats) {
    if (typeof b.t !== 'number' || !b.nombre) fallar('toma.json: cada beat es { "t": segundos, "nombre": "..." }');
    if (b.t <= previo) fallar(`toma.json: los beats tienen que estar en orden creciente (revisá "${b.nombre}")`);
    if (b.t >= cfg.duracion) fallar(`toma.json: el beat "${b.nombre}" (t=${b.t}) cae fuera de la duración`);
    previo = b.t;
  }
}

// toma.config.js: lo que la composición lee. Se regenera en cada comando para que toma.json sea la única fuente.
export function escribirConfigJs(raiz, cfg) {
  const datos = { ancho: cfg.ancho, alto: cfg.alto, fps: cfg.fps, duracion: cfg.duracion, beats: cfg.beats };
  const js = `// Generado por toma desde toma.json. No editar: cambiá toma.json.\nwindow.TOMA_CONFIG = ${JSON.stringify(datos, null, 2)};\n`;
  const ruta = path.join(raiz, 'toma.config.js');
  // Con git en autocrlf el archivo puede estar en CRLF: se compara sin los finales de línea para no reescribirlo.
  if (!fs.existsSync(ruta) || fs.readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n') !== js) fs.writeFileSync(ruta, js);
}

// Carga un paquete instalado en el proyecto (playwright, pngjs, ffmpeg-static).
export function requerirDelProyecto(raiz, nombre) {
  const req = createRequire(path.join(raiz, 'package.json'));
  try {
    return req(nombre);
  } catch {
    fallar(`falta el paquete "${nombre}" en el proyecto. Corré \`npm install\` en ${raiz} (o \`toma doctor\`).`);
  }
}

export function args(argv, definicion) {
  // Parser mínimo: --clave valor, --flag, y posicionales.
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const [k, v] = a.slice(2).split('=');
    if (definicion[k] === 'bool') out[k] = true;
    else if (definicion[k]) out[k] = v ?? argv[++i];
    else fallar(`opción desconocida: --${k}`);
  }
  return out;
}

// ---- contraste WCAG ----
function lum(hex) {
  const n = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contraste(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// ---- reporte con el mismo formato que los auditores anti-slop ----
const MARCA = { ok: '  ok ', alerta: 'ALERTA', info: ' info ', error: 'ERROR ' };
export function imprimirReporte(titulo, chequeos) {
  const alertas = chequeos.filter((c) => c.estado === 'alerta' || c.estado === 'error').length;
  console.log(`${titulo} · ${alertas} alertas\n`);
  for (const c of chequeos) {
    const valor = c.valor === undefined || c.valor === null ? '' : `: ${c.valor}`;
    const detalle = c.detalle ? `  (${c.detalle})` : '';
    console.log(`[${MARCA[c.estado]}] ${c.titulo}${valor}${detalle}`);
    if (c.estado !== 'ok') {
      for (const h of (c.hallazgos || []).slice(0, 8)) console.log(`         ${h}`);
      if ((c.hallazgos || []).length > 8) console.log(`         … y ${c.hallazgos.length - 8} más`);
      if (c.consejo && c.estado !== 'info') console.log(`         Arreglo: ${c.consejo}`);
    }
  }
  return alertas;
}
