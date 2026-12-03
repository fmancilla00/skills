#!/usr/bin/env node
// principios: mide los 12 principios de animación sobre una animación web, cuadro a cuadro.
//
//   node principios.mjs medir <archivo.html|carpeta|url> [--registro motion|ui] [--fps 30]
//                       [--sel "<selector>"] [--desde 0] [--hasta s] [--json] [--sin-graficos]
//   node principios.mjs kit <carpeta>        copia vida.js (los principios como funciones de t)
//   node principios.mjs autoprueba           corre el medidor sobre las piezas de prueba
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { muestrear, svgAPng, resolverObjetivo } from './lib/muestreo.mjs';
import { analizar, U } from './lib/metricas.mjs';
import { svgEspaciado } from './lib/grafico.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.dirname(AQUI);

function args(argv, spec) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const k = a.slice(2);
    if (spec[k] === 'bool') out[k] = true;
    else if (spec[k] === 'val') out[k] = argv[++i];
    else throw new Error(`opción desconocida: ${a}`);
  }
  return out;
}

const MARCA = { ok: '✓', alerta: '✗', info: '·' };
function imprimir(titulo, chequeos, extra) {
  console.log(`\n${titulo}`);
  if (extra) console.log(extra);
  console.log('');
  for (const c of chequeos) {
    console.log(`${MARCA[c.estado] || '?'} ${c.titulo}${c.valor !== undefined ? `: ${c.valor}` : ''}`);
    if (c.detalle) console.log(`    ${c.detalle}`);
    for (const h of c.hallazgos || []) console.log(`    - ${h}`);
    if (c.estado !== 'ok' && c.consejo) console.log(`    → ${c.consejo}`);
    if (c.estado === 'alerta' && c.fuente) console.log(`    (${c.fuente})`);
  }
  return chequeos.filter((c) => c.estado === 'alerta').length;
}

async function medir(argv) {
  const a = args(argv, { registro: 'val', fps: 'val', sel: 'val', desde: 'val', hasta: 'val', ancho: 'val', alto: 'val',
                         json: 'bool', 'sin-graficos': 'bool' });
  const objetivo = a._[0];
  if (!objetivo) throw new Error('uso: principios medir <archivo.html|carpeta|url> [--registro motion|ui] [--fps 30] [--sel "..."] [--hasta s]');
  const registro = a.registro || 'motion';
  if (!['motion', 'ui'].includes(registro)) throw new Error('--registro es motion o ui');
  const datos = await muestrear(objetivo, { fps: Number(a.fps || 30), sel: a.sel, desde: Number(a.desde || 0),
    hasta: a.hasta !== undefined ? Number(a.hasta) : undefined, ancho: a.ancho && Number(a.ancho), alto: a.alto && Number(a.alto) });
  const { chequeos, movimientos } = analizar(datos, { registro });

  const obj = resolverObjetivo(objetivo);
  const dir = path.join(obj.raiz, '.principios');
  fs.mkdirSync(dir, { recursive: true });
  const resumen = movimientos.map(({ P, pasos, prog, ...m }) => ({ ...m, pasada: Math.max(0, Math.max(...prog) - 1), anticipa: Math.max(0, -Math.min(...prog)) }));
  fs.writeFileSync(path.join(dir, 'medicion.json'), JSON.stringify({ registro, modo: datos.modo, fps: datos.fps, umbrales: U, chequeos, movimientos: resumen }, null, 2));
  let grafico = null;
  if (!a['sin-graficos']) {
    const g = svgEspaciado(datos, movimientos);
    if (g.elementos) {
      grafico = path.join(dir, 'espaciado.png');
      await svgAPng(g.svg, g.ancho, g.alto, grafico, obj.raiz);
    }
  }
  if (a.json) {
    console.log(JSON.stringify({ registro, chequeos, grafico }, null, 2));
    return chequeos.some((c) => c.estado === 'alerta') ? 1 : 0;
  }
  const alertas = imprimir(`principios · ${path.basename(obj.archivo || objetivo)} · registro ${registro}`, chequeos,
    `reloj: ${datos.modo} · ${datos.fps} fps · ${datos.muestras.length} cuadros · ${datos.nombres.length} elementos · ${movimientos.length} movimientos`);
  if (grafico) console.log(`\nGráfico de espaciado: ${grafico} (abrilo y miralo: puntos juntos = lento, separados = rápido)`);
  console.log(alertas ? `\n${alertas} alerta(s). Corregí y volvé a medir.` : '\nSin alertas. Mirá el gráfico de espaciado y un render antes de darlo por bueno.');
  return alertas ? 1 : 0;
}

function kit(argv) {
  const destino = argv[0];
  if (!destino) throw new Error('uso: principios kit <carpeta>');
  fs.mkdirSync(destino, { recursive: true });
  fs.copyFileSync(path.join(SKILL, 'kit', 'vida.js'), path.join(destino, 'vida.js'));
  console.log(`vida.js copiado en ${path.resolve(destino)}. Cargalo con <script src="vida.js"></script>: expone window.V.`);
  return 0;
}

// Las piezas de prueba dicen qué alertas tienen que salir: si el medidor cambia, esto lo muestra.
async function autoprueba() {
  const casos = JSON.parse(fs.readFileSync(path.join(SKILL, 'pruebas', 'esperado.json'), 'utf8'));
  fs.copyFileSync(path.join(SKILL, 'kit', 'vida.js'), path.join(SKILL, 'pruebas', 'vida.js'));   // la pieza viva lo usa
  let fallas = 0;
  for (const caso of casos) {
    const datos = await muestrear(path.join(SKILL, 'pruebas', caso.archivo), { fps: 30 });
    const { chequeos } = analizar(datos, { registro: caso.registro || 'motion' });
    const alertas = new Set(chequeos.filter((c) => c.estado === 'alerta').map((c) => c.titulo.split(':')[0]));
    const faltan = caso.alertas.filter((x) => !alertas.has(x));
    const sobran = [...alertas].filter((x) => !caso.alertas.includes(x));
    const bien = !faltan.length && !sobran.length;
    if (!bien) fallas++;
    console.log(`${bien ? '✓' : '✗'} ${caso.archivo} (${caso.registro || 'motion'})`);
    for (const f of faltan) console.log(`    falta la alerta: ${f}`);
    for (const s of sobran) console.log(`    alerta de más: ${s}`);
  }
  return fallas ? 1 : 0;
}

const AYUDA = `principios: los 12 principios de animación, medidos.

  medir <archivo|carpeta|url>   muestrea cuadro a cuadro y mide cada principio
      --registro motion|ui      motion (pieza, promo, logo) o ui (interfaz): cambian los rangos
      --fps 30                  cuadros por segundo del muestreo
      --sel "<selector>"        qué elementos seguir (por defecto [data-anim], [data-track],
                                o lo que tenga animaciones de CSS/WAAPI)
      --desde s --hasta s       tramo a medir
      --json                    salida para máquinas
      --sin-graficos            no generar .principios/espaciado.png
  kit <carpeta>                 copia vida.js
  autoprueba                    verifica el medidor con las piezas de pruebas/

El reloj se controla con window.__toma.seek, window.__seek(t), GSAP o Web Animations.
Requiere Playwright en el proyecto (npm i -D playwright && npx playwright install chromium).`;

const [cmd, ...resto] = process.argv.slice(2);
try {
  let codigo;
  if (cmd === 'medir') codigo = await medir(resto);
  else if (cmd === 'kit') codigo = kit(resto);
  else if (cmd === 'autoprueba') codigo = await autoprueba();
  else { console.log(AYUDA); codigo = cmd && cmd !== '--help' && cmd !== '-h' ? 1 : 0; }
  process.exit(codigo);
} catch (e) {
  console.error(`principios: ${e.message}`);
  process.exit(2);
}
