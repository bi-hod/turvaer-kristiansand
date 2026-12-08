// Beregner skyggekart for hele høydemodellen i bakgrunnen (Web Worker).
let D = null;
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') { D = m; return; }
  if (m.type !== 'shade' || !D) return;
  const { W, H, h, ps, maxH } = D, R = Math.PI / 180;
  const out = new Uint8ClampedArray(W * H * 4);
  if (m.alt > 0) {
    const tanA = Math.tan(m.alt * R), dx = Math.sin(m.az * R), dy = -Math.cos(m.az * R);
    const step = ps * tanA;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, h0 = h[i] + 1;
        const lim = maxH - h0;
        let fx = x, fy = y, rise = 0, sh = false;
        while (true) {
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
