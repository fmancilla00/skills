// toma init: arma un proyecto de motion listo para componer, verificar y renderizar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { KIT_DIR, SKILL_DIR, TOMA_MJS, FORMATOS, escribirJSON, escribirConfigJs, args, fallar, skillHermana } from './util.mjs';
import { catalogo, sortear, aplicar } from './look.mjs';
import { SONIDO_EJEMPLO } from './sonido.mjs';

const VERSIONES = { playwright: '^1.49.0', pngjs: '^7.0.0', 'ffmpeg-static': '^5.2.0' };

export async function comando(argv) {
  const a = args(argv, { formato: 'val', fps: 'val', duracion: 'val', look: 'val', nombre: 'val',
                         'sin-instalar': 'bool', forzar: 'bool' });
  const destino = a._[0];
  if (!destino) fallar('uso: toma init <carpeta> [--formato 16:9|9:16|1:1|4:5] [--fps 30] [--duracion 15] [--look nombre]');
  const raiz = path.resolve(destino);
  if (fs.existsSync(path.join(raiz, 'toma.json')) && !a.forzar) fallar(`ya hay un proyecto en ${raiz} (usá --forzar para pisarlo)`);

  const formato = a.formato || '16:9';
  if (!FORMATOS[formato]) fallar(`formato desconocido: ${formato}. Opciones: ${Object.keys(FORMATOS).join(', ')}`);
  const [ancho, alto] = FORMATOS[formato];
  const fps = Number(a.fps || 30);
  const duracion = Number(a.duracion || 15);
  const nombre = a.nombre || path.basename(raiz);

  fs.mkdirSync(path.join(raiz, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(raiz, 'assets', 'sfx'), { recursive: true });
  fs.mkdirSync(path.join(raiz, 'refs'), { recursive: true });
  fs.mkdirSync(path.join(raiz, '.claude'), { recursive: true });

  const cfg = {
    nombre, formato, ancho, alto, fps, duracion,
    comp: 'comp.html',
    beats: [{ t: 0, nombre: 'idea' }, { t: Math.min(3.2, duracion / 2), nombre: 'giro' }],
    audio: null,
    bpm: null,
  };
  escribirJSON(path.join(raiz, 'toma.json'), cfg);
  escribirJSON(path.join(raiz, 'sonido.json'), SONIDO_EJEMPLO);
  escribirConfigJs(raiz, cfg);
  for (const f of ['comp.html', 'motion.js']) fs.copyFileSync(path.join(KIT_DIR, f), path.join(raiz, f));
  // Si está la skill principios-animacion, sus principios como funciones de t (window.V) vienen incluidos.
  const vida = skillHermana('principios-animacion', 'kit', 'vida.js');
  if (fs.existsSync(vida)) {
    fs.copyFileSync(vida, path.join(raiz, 'vida.js'));
    const comp = path.join(raiz, 'comp.html');
    fs.writeFileSync(comp, fs.readFileSync(comp, 'utf8').replace('<script src="motion.js"></script>', '<script src="motion.js"></script>\n<script src="vida.js"></script>'));
  }

  // Look: el pedido, o un sorteo. Nunca un default fijo.
  let look, origenLook;
  if (a.look) {
    const cat = catalogo().looks;
    if (!cat[a.look]) fallar(`no existe el look "${a.look}". Ver \`toma look listar\`.`);
    look = { nombre: a.look, ...cat[a.look] };
    origenLook = 'elegido';
  } else {
    const semilla = Date.now() % 1e6;
    look = sortear(semilla, 1)[0];
    origenLook = `sorteado (semilla ${semilla})`;
  }

  const c = look.colores;
  const design = fs.readFileSync(path.join(KIT_DIR, 'DESIGN.md'), 'utf8')
    .replace(/{{nombre}}/g, nombre).replace(/{{ancho}}/g, ancho).replace(/{{alto}}/g, alto)
    .replace(/{{formato}}/g, formato).replace(/{{fps}}/g, fps).replace(/{{duracion}}/g, duracion)
    .replace(/{{look}}/g, look.nombre).replace(/{{clima}}/g, look.clima)
    .replace(/{{fondo}}/g, c.fondo).replace(/{{tinta}}/g, c.tinta).replace(/{{acento}}/g, c.acento)
    .replace(/{{display}}/g, `${look.display.familia} ${look.display.peso}`)
    .replace(/{{texto}}/g, `${look.texto.familia} ${look.texto.peso}`)
    .replace(/{{dur_entrada}}/g, '0.75');
  fs.writeFileSync(path.join(raiz, 'DESIGN.md'), design);
  aplicar(raiz, cfg, look);

  const cli = `node ${JSON.stringify(TOMA_MJS)}`;
  escribirJSON(path.join(raiz, 'package.json'), {
    name: nombre.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
    private: true,
    description: `Pieza de motion hecha con toma: ${nombre}`,
    scripts: {
      preview: `${cli} preview`,
      check: `${cli} check`,
      planilla: `${cli} planilla`,
      stills: `${cli} planilla`,
      sonido: `${cli} sonido`,
      render: `${cli} render`,
      borrador: `${cli} render`,
      final: `${cli} render --final`,
    },
    devDependencies: VERSIONES,
  });
  fs.writeFileSync(path.join(raiz, '.gitignore'), 'node_modules/\nrender/\n.toma/\n.principios/\n');
  escribirJSON(path.join(raiz, '.claude', 'launch.json'), {
    version: '0.0.1',
    configurations: [{ name: 'toma', runtimeExecutable: 'node', runtimeArgs: [TOMA_MJS, 'preview', '--puerto', '4173'], port: 4173 }],
  });
  fs.writeFileSync(path.join(raiz, 'README.md'), `# ${nombre}

Pieza de motion armada con [toma](https://github.com/fmancilla00/skills/tree/main/skills/toma).

| | |
|---|---|
| \`toma.json\` | tamaño, fps, duración y beats: la única fuente de verdad |
| \`DESIGN.md\` | brief, concepto, look y reglas de esta pieza |
| \`comp.html\` | la composición: todo es función del tiempo (\`motion.js\` y, si está, \`vida.js\`) |
| \`look.css\` | paleta y tipografías (\`toma look\`) |
| \`sonido.json\` | música, efectos grabados (en \`assets/sfx\`) y eventos (\`toma sonido\`) |
| \`assets/\`, \`refs/\` | material propio y referencias (\`toma capturar\`, \`toma referencia\`) |

\`\`\`bash
npm run preview   # vista previa en el navegador (?t=3.2 fija un instante, ?play reproduce)
npm run check     # verifica DESIGN.md, código y movimiento medido (reusa el resultado si nada cambió)
npm run planilla  # 1 · todas las escenas en una imagen: se mira antes de renderizar
npm run sonido    # mezcla música + efectos, sincronizada y a -14 LUFS
npm run borrador  # 2 · 360p sin blur, en segundos: ritmo y cortes
npm run final     # 3 · 1080p con motion blur, cuando el borrador está aprobado
\`\`\`
`);

  console.log(`Proyecto creado en ${raiz}`);
  console.log(`  ${ancho}×${alto} (${formato}) · ${fps} fps · ${duracion} s · look ${look.nombre} (${origenLook})`);

  if (!a['sin-instalar']) {
    console.log('\nInstalando dependencias (playwright, pngjs, ffmpeg-static)…');
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: raiz, stdio: 'inherit' });
    if (r.status !== 0) console.log('npm install falló: corré `toma doctor` en el proyecto para ver qué falta.');
  }

  console.log(`
Siguientes pasos:
  1. Completá los <completar> de DESIGN.md (brief, tres conceptos, por qué este look).
  2. Definí los beats en toma.json y reemplazá todo lo que tenga data-plantilla en comp.html.
  3. cd ${destino} && toma doctor && toma check`);
  return 0;
}
