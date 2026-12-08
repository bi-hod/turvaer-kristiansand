// Høydedata (AWS Terrain Tiles, terrarium-format) for skyggeberegning.
// Flisene lastes ved behov og gjenbrukes, slik at hele regionen (Lindesnes–Arendal–Hovden) kan dekkes.
export const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const R = Math.PI / 180;
const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z;
const lat2y = (lat, z) => (1 - Math.log(Math.tan(lat * R) + 1 / Math.cos(lat * R)) / Math.PI) / 2 * 2 ** z;
const x2lon = (x, z) => x / 2 ** z * 360 - 180;
const y2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / 2 ** z; return Math.atan(Math.sinh(n)) / R; };
const tiles = new Map();
const key = (z, x, y) => `${z}/${x}/${y}`;
let cv = null, ctx = null;

function loadImg(url) {
  return new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = () => rej(new Error('tile')); im.src = url;
  });
}
function decode(im) {
  if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = 256; ctx = cv.getContext('2d', { willReadFrequently: true }); }
  ctx.clearRect(0, 0, 256, 256); ctx.drawImage(im, 0, 0);
  const px = ctx.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) { const v = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768; h[i] = v > 0 ? v : 0; }
  return h;
}
function loadTile(z, x, y) {
  const k = key(z, x, y);
  if (tiles.has(k)) return Promise.resolve(tiles.get(k));
  const p = loadImg(DEM_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y))
    .then((im) => { const h = decode(im); tiles.set(k, h); return h; })
    .catch(() => { tiles.set(k, null); return null; });
  tiles.set(k, p);
  return p;
}
const getTile = (z, x, y) => { const v = tiles.get(key(z, x, y)); return v instanceof Float32Array ? v : null; };

function tileRange([w, s, e, n], z) {
  return { x0: Math.floor(lon2x(w, z)), x1: Math.floor(lon2x(e, z)), y0: Math.floor(lat2y(n, z)), y1: Math.floor(lat2y(s, z)) };
}
export async function ensure(bbox, z = 10) {
  const r = tileRange(bbox, z), jobs = [];
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) jobs.push(loadTile(z, x, y));
  await Promise.all(jobs);
}
export function heightAt(lon, lat, z = 10) {
  const fx = lon2x(lon, z), fy = lat2y(lat, z), tx = Math.floor(fx), ty = Math.floor(fy);
  const t = getTile(z, tx, ty); if (!t) return null;
  return t[Math.min(255, Math.floor((fy - ty) * 256)) * 256 + Math.min(255, Math.floor((fx - tx) * 256))];
}

// Ligger punktet i skygge fra terrenget? true/false, eller null hvis høydedata ikke er lastet.
export function pointShadow(lon, lat, az, alt) {
  if (alt <= 0) return false;
  const h0 = heightAt(lon, lat); if (h0 == null) return null;
  const step = 60, tanA = Math.tan(alt * R), dN = Math.cos(az * R) * step, dE = Math.sin(az * R) * step;
  const mLat = 111320, mLon = 111320 * Math.cos(lat * R);
  let la = lat, lo = lon;
  for (let s = 1; s <= 320; s++) {
    la += dN / mLat; lo += dE / mLon;
    const rise = s * step * tanA;
    if (rise > 2200) break;
    const h = heightAt(lo, la); if (h == null) break;
    if (h - (h0 + 2) > rise) return true;
  }
  return false;
}

// Sammenhengende høydegrid for et kartutsnitt; zoomnivå velges så det blir maks 16 fliser.
export async function buildGrid(bbox, maxTiles = 16) {
  let z = 11, r;
  for (; z > 5; z--) { r = tileRange(bbox, z); if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= maxTiles) break; }
  const jobs = [];
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) jobs.push(loadTile(z, x, y));
  await Promise.all(jobs);
  const nx = r.x1 - r.x0 + 1, ny = r.y1 - r.y0 + 1, W = nx * 256, H = ny * 256, h = new Float32Array(W * H);
  let maxH = 0, any = false;
  for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
    const t = getTile(z, r.x0 + tx, r.y0 + ty); if (!t) continue; any = true;
    for (let j = 0; j < 256; j++) {
      const row = (ty * 256 + j) * W + tx * 256;
      for (let i = 0; i < 256; i++) { const v = t[j * 256 + i]; h[row + i] = v; if (v > maxH) maxH = v; }
    }
  }
  if (!any) return null;
  const latc = (bbox[1] + bbox[3]) / 2, ps = 40075016.686 * Math.cos(latc * R) / (2 ** z * 256);
  const W0 = x2lon(r.x0, z), E0 = x2lon(r.x1 + 1, z), N0 = y2lat(r.y0, z), S0 = y2lat(r.y1 + 1, z);
  return { W, H, h, ps, maxH, z, coords: [[W0, N0], [E0, N0], [E0, S0], [W0, S0]] };
}
