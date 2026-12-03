// toma referencia: leer un video de referencia en números antes de componer.
// No se copia su contenido: se miden su ritmo, sus cortes, sus pausas y su paleta.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { leerProyecto, requerirDelProyecto, args, fallar } from './util.mjs';
import { decodificar, analizarTema } from './audio.mjs';

const FPS = 10, AW = 96, AH = 54;

function crudo(ffmpeg, archivo, filtro) {
  const r = spawnSync(ffmpeg, ['-v', 'error', '-i', archivo, '-vf', filtro, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) fallar(`ffmpeg no pudo leer ${archivo}: ${String(r.stderr).slice(0, 200)}`);
  return r.stdout;
}

function kmedias(px, k, iter = 12) {
  const n = px.length / 3;
  const c = Array.from({ length: k }, (_, i) => { const j = Math.floor(((i + 0.5) / k) * n) * 3; return [px[j], px[j + 1], px[j + 2]]; });
  const asig = new Uint8Array(n);
  for (let it = 0; it < iter; it++) {
    const suma = c.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let mejor = 0, d0 = Infinity;
      for (let q = 0; q < k; q++) {
        const d = (px[i * 3] - c[q][0]) ** 2 + (px[i * 3 + 1] - c[q][1]) ** 2 + (px[i * 3 + 2] - c[q][2]) ** 2;
        if (d < d0) { d0 = d; mejor = q; }
      }
      asig[i] = mejor;
      const s = suma[mejor]; s[0] += px[i * 3]; s[1] += px[i * 3 + 1]; s[2] += px[i * 3 + 2]; s[3]++;
    }
    suma.forEach((s, q) => { if (s[3]) c[q] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const cuenta = new Array(k).fill(0);
  for (const q of asig) cuenta[q]++;
  const hex = (v) => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  return c.map((v, q) => ({ hex: hex(v), pct: Math.round((100 * cuenta[q]) / n) })).filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct);
}

export async function comando(argv) {
  const a = args(argv, { salida: 'val' });
  const archivo = a._[0];
  if (!archivo) fallar('uso: toma referencia <video.mp4> [--salida refs/x.md]');
  const { raiz } = leerProyecto();
  const ruta = path.resolve(archivo);
  if (!fs.existsSync(ruta)) fallar(`no encuentro ${archivo}`);
  const ffmpeg = requerirDelProyecto(raiz, 'ffmpeg-static');

  // Luminancia chica a 10 fps: alcanza para cortes, energía y quietud.
  const g = crudo(ffmpeg, ruta, `fps=${FPS},scale=${AW}:${AH},format=gray`);
  const tam = AW * AH, n = Math.floor(g.length / tam);
  if (n < 3) fallar('el video es demasiado corto para analizarlo');
  const dif = [0];
  for (let f = 1; f < n; f++) {
    let s = 0;
    for (let i = 0; i < tam; i++) s += Math.abs(g[f * tam + i] - g[(f - 1) * tam + i]);
    dif.push(s / tam);
  }
  const dur = n / FPS;

  // Cortes: un salto que se despega de su vecindario.
  const cortes = [];
  for (let f = 1; f < n; f++) {
    const vecinos = dif.slice(Math.max(1, f - 5), f).concat(dif.slice(f + 1, f + 6)).sort((x, y) => x - y);
    const mediana = vecinos[Math.floor(vecinos.length / 2)] || 0;
    if (dif[f] > 14 && dif[f] > 3 * mediana + 4 && (!cortes.length || f / FPS - cortes[cortes.length - 1] > 0.3)) cortes.push(+(f / FPS).toFixed(2));
  }
  const bordes = [0, ...cortes, dur];
  const planos = bordes.slice(1).map((b, i) => +(b - bordes[i]).toFixed(2));
  const media = planos.reduce((x, y) => x + y, 0) / planos.length;
  const cv = planos.length > 1 ? Math.sqrt(planos.reduce((s, x) => s + (x - media) ** 2, 0) / planos.length) / media : 0;

  // Quietud y energía.
  const quietos = dif.slice(1).map((d) => d < 0.6);
  let racha = 0, mejor = 0;
  for (const q of quietos) { racha = q ? racha + 1 : 0; mejor = Math.max(mejor, racha); }
  const fracQuieto = quietos.filter(Boolean).length / quietos.length;
  const escala = ' .:-=+*#%@';
  const tope = Math.max(...dif.slice(1).filter((d, i) => !cortes.includes(+((i + 1) / FPS).toFixed(2)))) || 1;
  const filas = [];
  for (let t0 = 0; t0 < dur; t0 += 10) {
    let fila = '';
    for (let t = t0; t < Math.min(dur, t0 + 10); t += 0.25) {
      const seg = dif.slice(Math.round(t * FPS), Math.round((t + 0.25) * FPS));
      const v = seg.length ? Math.max(...seg) : 0;
      fila += cortes.some((c) => c >= t && c < t + 0.25) ? '|' : escala[Math.min(9, Math.round((9 * v) / tope))];
    }
    filas.push(`${String(t0).padStart(3)} s  ${fila}`);
  }

  // Paleta: un frame por segundo, chico.
  const rgb = crudo(ffmpeg, ruta, 'fps=1,scale=48:27,format=rgb24');
  const paleta = kmedias(rgb, 6);

  // Audio, si tiene.
  let musica = null;
  try {
    const x = decodificar(ffmpeg, ruta);
    if (x.length > 11025 * 2 && x.some((v) => Math.abs(v) > 0.01)) musica = analizarTema(x);
  } catch { /* sin pista de audio */ }

  const nombre = path.basename(ruta).replace(/\.[^.]+$/, '');
  const md = `# Referencia: ${path.basename(ruta)}

Medido con \`toma referencia\`. Usalo para decidir ritmo, pausas y paleta en DESIGN.md; no para copiar el contenido.

| | |
|---|---|
| Duración | ${dur.toFixed(1)} s |
| Cortes | ${cortes.length} (${cortes.join(', ') || 'ninguno: una sola toma'}) |
| Planos | ${planos.length}, media ${media.toFixed(2)} s, CV ${cv.toFixed(2)} ${cv < 0.25 && planos.length > 2 ? '(parejo: cadencia de diapositiva)' : ''} |
| Quietud | ${Math.round(fracQuieto * 100)} % de los frames; tramo quieto más largo ${(mejor / FPS).toFixed(1)} s |
| Música | ${musica ? `${musica.bpm} BPM, primer tiempo ${musica.primer_golpe} s${musica.drop ? `, drop en ${musica.drop.t} s` : ''}` : 'sin pista de audio'} |

## Energía (cada carácter = 0,25 s; \`|\` = corte)

\`\`\`
${filas.join('\n')}
\`\`\`

## Paleta dominante

${paleta.map((p) => `- \`${p.hex}\` ${p.pct} %`).join('\n')}

## Para el DESIGN.md

- Qué tomar de esta referencia (ritmo, pausas, cámara, paleta): <completar>
- Qué no tomar: <completar>
`;
  const salida = path.resolve(a.salida || path.join(raiz, 'refs', `${nombre}.analisis.md`));
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, md);
  console.log(md.replace(/^# .*\n\n.*\n\n/, ''));
  console.log(`→ ${salida}`);
  return 0;
}
