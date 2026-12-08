// Beregner skyggekart for et høydegrid i bakgrunnen (Web Worker).
self.onmessage = (e) => {
  const m = e.data;
  if (m.type !== 'shade') return;
  const { W, H, h, ps, maxH } = m, R = Math.PI / 180;
  const out = new Uint8ClampedArray(W * H * 4);
  if (m.alt > 0) {
    const tanA = Math.tan(m.alt * R), dx = Math.sin(m.az * R), dy = -Math.cos(m.az * R), step = ps * tanA;
    const maxSteps = Math.max(60, Math.min(500, Math.round(15000 / ps))); // maks 15 km mot sola
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, h0 = h[i] + 1, lim = maxH - h0;
        let fx = x, fy = y, rise = 0, sh = false, n = 0;
        while (n++ < maxSteps) {
          fx += dx; fy += dy; rise += step;
          if (rise > lim) break;
          const xx = fx | 0, yy = fy | 0;
          if (fx < 0 || fy < 0 || xx >= W || yy >= H) break;
          if (h[yy * W + xx] - h0 > rise) { sh = true; break; }
        }
        if (sh) { const o = i * 4; out[o] = 10; out[o + 1] = 28; out[o + 2] = 40; out[o + 3] = 120; }
      }
    }
  }
  self.postMessage({ id: m.id, W, H, buf: out.buffer }, [out.buffer]);
};
