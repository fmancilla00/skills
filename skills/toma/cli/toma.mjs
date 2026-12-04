#!/usr/bin/env node
// toma: proyectos de motion de una sola toma, armados, medidos y renderizados desde la terminal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ErrorToma, TOMA_MJS } from './lib/util.mjs';

const AYUDA = `toma: motion de una sola toma, con herramientas en vez de reglas de memoria.

Uso: toma <comando> [opciones]

  init <carpeta>      arma un proyecto: toma.json, DESIGN.md, comp.html, look, dependencias
                      --formato 16:9|9:16|1:1|4:5  --fps 30  --duracion 15  --look <nombre>  --sin-instalar
  doctor              revisa Node, Playwright/Chromium, ffmpeg y el auditor anti-slop
  look listar         looks del catálogo (sin las tipografías y paletas de siempre)
  look sortear        mezcla paletas y tipografías para no converger   --semilla N  --n 3
  look aplicar <x>    escribe look.css y actualiza toma.json y DESIGN.md (x = nombre o sorteo-N)
  musica <tema>       tempo, primer tiempo, compases, cortes y drop de un tema   --aplicar (audio + beats)  --cada 4
  beats --bpm N       grilla de golpes desde el índice   --cada 4  --offset 0  --aplicar (reescribe los beats)
  referencia <video>  cortes, largo de planos, energía, quietud, paleta y música de una referencia → refs/
  capturar <url>      captura nítida (2x) de una página o un --selector, con sus colores y tipografías reales
  sonido              efectos sintetizados o grabados desde __toma.eventos y sonido.json, por un bus fijo
                      (+1 frame, sala común, música agachada, pegamento, -14 LUFS / -1 dBTP) → render/mezcla.wav
                      --paleta (escuchar los materiales)  --espectro (espectrograma de la mezcla)
  preview             sirve la composición: ?play reproduce, ?t=2.5 fija un instante   --puerto 4173
  planilla            todas las escenas en una imagen (.toma/planilla.png), elegidas por lo que pasa en pantalla:
                      se mira antes de renderizar   --max 30  --columnas 6  --ancho 300  --tiempos 0.5,2,4 (a mano)
                      (stills es el mismo comando)
  check               la puerta antes de mostrar: DESIGN.md, plantilla, contrato f(t), look, cadencia,
                      quietud, continuidad entre beats, títulos quietos, cuadro, legibilidad y lectura quieta.
                      Reparte la sonda en procesos y reusa el resultado si nada cambió
                      --rapido (sin navegador)  --paso 0.1  --json  --forzar  --trabajadores N
  render              borrador 360p sin blur, repartido en procesos (usa la mezcla si existe)
                      --final (1080p con motion blur: el que se publica)  --4k (4K60)  --audio x.mp3
                      --desde 2 --hasta 6 (un tramo)  --salida archivo.mp4  --trabajadores N  --escala --fps --obturador
  instalar-comando    crea ~/.local/bin/toma para llamarlo como \`toma\`

Todos los comandos salvo init se corren dentro del proyecto (buscan toma.json hacia arriba).`;

async function main() {
  const [cmd, ...resto] = process.argv.slice(2);
  switch (cmd) {
    case 'init': return (await import('./lib/init.mjs')).comando(resto);
    case 'doctor': return (await import('./lib/herramientas.mjs')).doctor(resto);
    case 'look': return (await import('./lib/look.mjs')).comando(resto);
    case 'musica': return (await import('./lib/audio.mjs')).musica(resto);
    case 'sonido': return (await import('./lib/sonido.mjs')).comando(resto);
    case 'referencia': return (await import('./lib/referencia.mjs')).comando(resto);
    case 'capturar': return (await import('./lib/herramientas.mjs')).capturar(resto);
    case 'beats': return (await import('./lib/herramientas.mjs')).beats(resto);
    case 'preview': return (await import('./lib/herramientas.mjs')).preview(resto);
    case 'planilla': case 'stills': return (await import('./lib/planilla.mjs')).comando(resto);
    case '_sonda': return (await import('./lib/check.mjs')).comandoSonda(resto);
    case 'check': return (await import('./lib/check.mjs')).comando(resto);
    case 'render': return (await import('./lib/render.mjs')).comando(resto);
    case 'instalar-comando': {
      const bin = path.join(os.homedir(), '.local', 'bin');
      fs.mkdirSync(bin, { recursive: true });
      const destino = path.join(bin, 'toma');
      fs.writeFileSync(destino, `#!/bin/sh\nexec node ${JSON.stringify(TOMA_MJS)} "$@"\n`, { mode: 0o755 });
      console.log(`Listo: ${destino}. Si \`toma\` no se encuentra, agregá ${bin} a tu PATH.`);
      return 0;
    }
    case undefined: case '-h': case '--help': case 'ayuda':
      console.log(AYUDA); return 0;
    default:
      console.error(`comando desconocido: ${cmd}\n`); console.log(AYUDA); return 2;
  }
}

main().then((c) => process.exit(c ?? 0)).catch((e) => {
  if (e instanceof ErrorToma) { console.error(`toma: ${e.message}`); process.exit(2); }
  console.error(e); process.exit(3);
});
