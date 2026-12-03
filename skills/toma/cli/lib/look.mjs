// toma look: elegir, sortear y aplicar un look (paleta + tipografías) sin caer en los defaults.
import fs from 'node:fs';
import path from 'node:path';
import { KIT_DIR, leerJSON, escribirJSON, leerProyecto, contraste, fallar, args } from './util.mjs';

export function catalogo() {
  return leerJSON(path.join(KIT_DIR, 'looks.json'));
}

function urlFuente({ familia, peso }) {
  const pesos = [...new Set([400, peso])].sort((a, b) => a - b).join(';');
  return `https://fonts.googleapis.com/css2?family=${familia.replace(/ /g, '+')}:wght@${pesos}&display=block`;
}

export function css(look) {
  const familias = [look.display, look.texto, look.mono].filter(Boolean);
  const unicas = [...new Map(familias.map((f) => [`${f.familia}|${f.peso}`, f])).values()];
  const imports = unicas.map((f) => `@import url('${urlFuente(f)}');`).join('\n');
  const c = look.colores;
  return `/* Generado por \`toma look\`: ${look.nombre}. Para cambiarlo, \`toma look aplicar <otro>\`. */
${imports}

:root {
  --fondo: ${c.fondo};
  --superficie: ${c.superficie};
  --tinta: ${c.tinta};
  --apoyo: ${c.apoyo};
  --linea: ${c.linea};
  --acento: ${c.acento};
  --display: '${look.display.familia}', system-ui, sans-serif;
  --display-peso: ${look.display.peso};
  --texto: '${look.texto.familia}', system-ui, sans-serif;
  --texto-peso: ${look.texto.peso};
  --mono: '${(look.mono || look.texto).familia}', ui-monospace, monospace;
}
`;
}

export function chequearContraste(look) {
  const c = look.colores;
  return {
    tinta: contraste(c.tinta, c.fondo),
    acento: contraste(c.acento, c.fondo),
    apoyo: contraste(c.apoyo, c.fondo),
  };
}

// Escribe look.css y registra el look en toma.json y DESIGN.md.
export function aplicar(raiz, cfg, look) {
  fs.writeFileSync(path.join(raiz, 'look.css'), css(look));
  cfg.look = look;
  escribirJSON(path.join(raiz, 'toma.json'), cfg);
  const design = path.join(raiz, 'DESIGN.md');
  if (fs.existsSync(design)) {
    let md = fs.readFileSync(design, 'utf8');
    const c = look.colores;
    md = md.replace(/^- Look: .*$/m, `- Look: ${look.nombre} — ${look.clima}`)
      .replace(/^- Paleta \(look\.css\): .*$/m, `- Paleta (look.css): fondo ${c.fondo} · tinta ${c.tinta} · acento ${c.acento}`)
      .replace(/^- Tipografías: .*$/m, `- Tipografías: display ${look.display.familia} ${look.display.peso} · texto ${look.texto.familia} ${look.texto.peso}`);
    fs.writeFileSync(design, md);
  }
}

function azar(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Mezcla paletas y parejas tipográficas del catálogo. Descarta combinaciones con poco contraste.
export function sortear(semilla, n = 3) {
  const looks = Object.entries(catalogo().looks);
  const rnd = azar(semilla);
  const salida = [];
  for (let intentos = 0; salida.length < n && intentos < 200; intentos++) {
    const [np, paleta] = looks[Math.floor(rnd() * looks.length)];
    const [nt, tipos] = looks[Math.floor(rnd() * looks.length)];
    if (np === nt) continue;
    const look = { nombre: `${np}+${nt}`, clima: `colores de "${np}", tipografías de "${nt}"`,
                   colores: paleta.colores, display: tipos.display, texto: tipos.texto, mono: tipos.mono };
    const k = chequearContraste(look);
    if (k.tinta < 7 || k.acento < 2.5) continue;
    if (salida.some((s) => s.nombre === look.nombre)) continue;
    salida.push(look);
  }
  return salida;
}

function describir(look) {
  const k = chequearContraste(look);
  return `${look.nombre.padEnd(24)} ${look.clima}\n${' '.repeat(25)}display ${look.display.familia} ${look.display.peso} · texto ${look.texto.familia} · ` +
    `fondo ${look.colores.fondo} · acento ${look.colores.acento} · contraste tinta ${k.tinta.toFixed(1)}:1, acento ${k.acento.toFixed(1)}:1`;
}

export async function comando(argv) {
  const a = args(argv, { semilla: 'val', n: 'val' });
  const [sub, nombre] = a._;
  const cat = catalogo();

  if (!sub || sub === 'listar') {
    console.log('Looks del catálogo (puntos de partida; el DESIGN.md tiene que decir por qué este):\n');
    for (const [n, l] of Object.entries(cat.looks)) console.log(describir({ nombre: n, ...l }) + '\n');
    console.log('Otros: `toma look sortear` mezcla paletas y tipografías; `toma look aplicar <nombre|sorteo-N>`.');
    return 0;
  }

  if (sub === 'sortear') {
    const semilla = a.semilla ? Number(a.semilla) : Date.now() % 1e6;
    const candidatos = sortear(semilla, Number(a.n || 3));
    const { raiz } = leerProyecto();
    fs.mkdirSync(path.join(raiz, '.toma'), { recursive: true });
    escribirJSON(path.join(raiz, '.toma', 'sorteo.json'), { semilla, candidatos });
    console.log(`Sorteo (semilla ${semilla}). Elegí uno con \`toma look aplicar sorteo-N\`:\n`);
    candidatos.forEach((l, i) => console.log(`sorteo-${i + 1}  ` + describir(l) + '\n'));
    return 0;
  }

  if (sub === 'aplicar') {
    if (!nombre) fallar('uso: toma look aplicar <nombre del catálogo | sorteo-N>');
    const { raiz, cfg } = leerProyecto();
    let look;
    if (nombre.startsWith('sorteo-')) {
      const ruta = path.join(raiz, '.toma', 'sorteo.json');
      if (!fs.existsSync(ruta)) fallar('no hay sorteo guardado: corré `toma look sortear` primero');
      look = leerJSON(ruta).candidatos[Number(nombre.split('-')[1]) - 1];
      if (!look) fallar(`no existe ${nombre} en el último sorteo`);
    } else {
      if (!cat.looks[nombre]) fallar(`no existe el look "${nombre}". Ver \`toma look listar\`.`);
      look = { nombre, ...cat.looks[nombre] };
    }
    aplicar(raiz, cfg, look);
    console.log(`Look aplicado: ${describir(look)}\nSe escribió look.css y se actualizaron toma.json y DESIGN.md.`);
    return 0;
  }

  fallar(`subcomando desconocido: look ${sub}. Usá listar, sortear o aplicar.`);
}
