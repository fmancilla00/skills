// Gráficos de espaciado, al estilo de los timing charts de Williams: por elemento, el camino con
// un punto por cuadro (puntos juntos = lento, separados = rápido) y la rapidez en el tiempo.
// Leé la imagen: ahí se ve el slow in/out, los arcos, la pasada y lo que arranca o frena en seco.

const esc = (s) => String(s).replace(/[<&>]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;' }[c]));

export function svgEspaciado(datos, movs, { max = 8 } = {}) {
  const { muestras, nombres, fps } = datos;
  const movidos = nombres.map((n, j) => ({ n, j, movs: movs.filter((m) => m.j === j) })).filter((x) => x.movs.length).slice(0, max);
  const PW = 1200, PH = 260, M = 16;
  const H = movidos.length * PH + M;
  const T = muestras[muestras.length - 1].t;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${H}" font-family="ui-monospace, monospace" font-size="12">`;
  movidos.forEach(({ n, j, movs: ms }, fila) => {
    const y0 = M + fila * PH;
    const S = muestras.map((m) => m.els[j]);
    svg += `<text x="${M}" y="${y0 + 14}" font-weight="700" fill="#1b1b1b">${esc(n)}</text>`;
    // Camino: caja de 380×210, misma escala en x e y.
    const xs = S.map((e) => e.cx), ys = S.map((e) => e.cy);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const ext = Math.max(maxx - minx, maxy - miny, 1);
    const bx = M, by = y0 + 24, bw = 380, bh = 210;
    const k = Math.min(bw, bh) / ext * 0.9;
    const px = (x) => bx + bw / 2 + (x - (minx + maxx) / 2) * k, py = (y) => by + bh / 2 + (y - (miny + maxy) / 2) * k;
    svg += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#fff" stroke="#ddd"/>`;
    svg += `<polyline fill="none" stroke="#c9c9c9" stroke-width="1" points="${S.map((e) => `${px(e.cx).toFixed(1)},${py(e.cy).toFixed(1)}`).join(' ')}"/>`;
    S.forEach((e, i) => {
      const activo = ms.some((m) => i >= m.i0 && i <= m.i1);
      if (!activo || e.o < 0.05) return;
      svg += `<circle cx="${px(e.cx).toFixed(1)}" cy="${py(e.cy).toFixed(1)}" r="2.6" fill="#1f5fbf" fill-opacity="${Math.max(0.25, e.o).toFixed(2)}"/>`;
    });
    svg += `<text x="${bx + 4}" y="${by + bh - 6}" fill="#888">camino · 1 punto = 1 cuadro (${fps} fps) · ${Math.round(ext)} px</text>`;
    // Rapidez (px/s) en el tiempo, más escala y opacidad.
    const cx0 = bx + bw + 30, cw = PW - cx0 - M, ch = 210, cy0 = by;
    const v = S.map((e, i) => (i ? Math.hypot(e.cx - S[i - 1].cx, e.cy - S[i - 1].cy) * fps : 0));
    const vmax = Math.max(...v, 1);
    const tx = (t) => cx0 + (t / T) * cw;
    svg += `<rect x="${cx0}" y="${cy0}" width="${cw}" height="${ch}" fill="#fff" stroke="#ddd"/>`;
    for (const m of ms) svg += `<rect x="${tx(m.t0)}" y="${cy0}" width="${Math.max(1, tx(m.t1) - tx(m.t0))}" height="${ch}" fill="#1f5fbf" fill-opacity="0.06"/>`;
    const linea = (vals, escala, color, ancho = 1.6) => `<polyline fill="none" stroke="${color}" stroke-width="${ancho}" points="${vals.map((x, i) => `${tx(muestras[i].t).toFixed(1)},${(cy0 + ch - 6 - escala(x) * (ch - 20)).toFixed(1)}`).join(' ')}"/>`;
    svg += linea(v, (x) => x / vmax, '#1f5fbf', 2);
    const sMax = Math.max(...S.map((e) => Math.max(Math.abs(e.sx), Math.abs(e.sy))), 1.05);
    svg += linea(S.map((e) => e.sx), (x) => x / sMax, '#d7761e', 1.2);
    svg += linea(S.map((e) => e.sy), (x) => x / sMax, '#b0452a', 1.2);
    svg += linea(S.map((e) => e.o), (x) => x, '#5a9a5a', 1.2);
    svg += `<text x="${cx0 + 6}" y="${cy0 + 14}" fill="#1f5fbf">rapidez (máx ${Math.round(vmax)} px/s)</text>`;
    svg += `<text x="${cx0 + 260}" y="${cy0 + 14}" fill="#d7761e">sx</text><text x="${cx0 + 284}" y="${cy0 + 14}" fill="#b0452a">sy</text><text x="${cx0 + 308}" y="${cy0 + 14}" fill="#5a9a5a">opacidad</text>`;
    for (let t = 0; t <= T + 1e-9; t += T > 12 ? 2 : 1) svg += `<text x="${tx(t) - 6}" y="${cy0 + ch + 14}" fill="#888">${t}s</text>`;
  });
  svg += '</svg>';
  return { svg, ancho: PW, alto: H, elementos: movidos.length };
}
