// Høydedata (AWS Terrain Tiles, terrarium-format) for skyggeberegning.
export const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const R = Math.PI / 180;
const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z;
const lat2y = (lat, z) => (1 - Math.log(Math.tan(lat * R) + 1 / Math.cos(lat * R)) / Math.PI) / 2 * 2 ** z;
const x2lon = (x, z) => x / 2 ** z * 360 - 180;
const y2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / 2 ** z; return Math.atan(Math.sinh(n)) / R; };

function loadImg(url) {
  return new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = () => rej(new Error('tile')); im.src = url;
  });
}

export async function loadDEM([w, s, e, n], z = 10) {
  const tx0 = Math.floor(lon2x(w, z)), tx1 = Math.floor(lon2x(e, z));
  const ty0 = Math.floor(lat2y(n, z)), ty1 = Math.floor(lat2y(s, z));
  const nx = tx1 - tx0 + 1, ny = ty1 - ty0 + 1, W = nx * 256, H = ny * 256;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  let ok = 0;
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    jobs.push(loadImg(DEM_URL.replace('{z}', z).replace('{x}', tx).replace('{y}', ty))
      .then(im => { ctx.drawImage(im, (tx - tx0) * 256, (ty - ty0) * 256); ok++; }).catch(() => {}));
  }
  await Promise.all(jobs);
  if (!ok) throw new Error('Ingen høydedata');
  const px = ctx.getImageData(0, 0, W, H).data, h = new Float32Array(W * H);
  let maxH = 0;
  for (let i = 0; i < W * H; i++) {
    const v = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
    h[i] = v > 0 ? v : 0; if (h[i] > maxH) maxH = h[i];
  }
  const latc = (s + n) / 2;
  const ps = 40075016.686 * Math.cos(latc * R) / (2 ** z * 256);
  const W0 = x2lon(tx0, z), E0 = x2lon(tx1 + 1, z), N0 = y2lat(ty0, z), S0 = y2lat(ty1 + 1, z);
  return { W, H, h, z, tx0, ty0, ps, maxH, coords: [[W0, N0], [E0, N0], [E0, S0], [W0, S0]] };
}

export function toPx(dem, lon, lat) {
  return [(lon2x(lon, dem.z) - dem.tx0) * 256, (lat2y(lat, dem.z) - dem.ty0) * 256];
}

// Ligger punktet i terrengskygge? Marsjerer mot sola i høydemodellen.
export function pointShadow(dem, lon, lat, az, alt) {
  if (!dem || alt <= 0) return false;
  const [px, py] = toPx(dem, lon, lat);
  const { W, H, h, ps, maxH } = dem;
  const xi = Math.round(px), yi = Math.round(py);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return false;
  const h0 = h[yi * W + xi] + 2, tanA = Math.tan(alt * R), dx = Math.sin(az * R), dy = -Math.cos(az * R);
  for (let s = 1; s < 2000; s++) {
    const rise = s * ps * tanA;
    if (rise > maxH - h0) return false;
    const x = Math.round(px + dx * s), y = Math.round(py + dy * s);
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    if (h[y * W + x] - h0 > rise) return true;
  }
  return false;
}
