// Reparto en paralelo: la composición es f(t), así que cualquier tramo se puede calcular en otro proceso.
// Cada trabajador es un `toma` hijo con su propio Chromium; el padre junta los resultados.
import os from 'node:os';
import { spawn } from 'node:child_process';
import { TOMA_MJS } from './util.mjs';

// Cuántos procesos: la mitad de los núcleos (cada Chromium usa varios), hasta 8, y lo que deje la memoria libre.
export function trabajadores(pedidos, { porTrabajadorGB = 0.7 } = {}) {
  if (pedidos) return Math.max(1, Number(pedidos));
  const porNucleos = Math.max(1, Math.floor(os.cpus().length / 2));
  const porMemoria = Math.max(1, Math.floor((os.freemem() / 2 ** 30 - 1.5) / porTrabajadorGB));
  return Math.min(8, porNucleos, porMemoria);
}

// Parte [desde, hasta) en n tramos que caen en cuadros enteros, para que la suma de cuadros dé exacta.
export function tramos(desde, hasta, fps, n) {
  const f0 = Math.round(desde * fps), f1 = Math.round(hasta * fps);
  const total = f1 - f0;
  n = Math.max(1, Math.min(n, Math.floor(total / fps) || 1));   // no vale la pena un trabajador por menos de 1 s
  return Array.from({ length: n }, (_, i) => {
    const a = f0 + Math.round((total * i) / n), b = f0 + Math.round((total * (i + 1)) / n);
    return { desde: a / fps, hasta: b / fps, cuadros: b - a };
  });
}

// Corre `toma <argv>` en un proceso hijo dentro del proyecto. Resuelve con la salida estándar.
export function hijo(argv, { cwd, alProgreso } = {}) {
  return new Promise((ok, mal) => {
    const p = spawn(process.execPath, [TOMA_MJS, ...argv], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; alProgreso?.(String(d)); });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (c) => (c === 0 ? ok(out) : mal(new Error(`toma ${argv[0]} (hijo) salió con ${c}: ${err.trim().slice(-400)}`))));
  });
}
