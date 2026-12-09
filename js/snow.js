// Snødybde, nysnø og sjøtemperatur fra Open-Meteo (gratis, uten nøkkel).
// Snø: modellert snødybde og snøfall (DWD ICON). Sjø: modellert overflatetemperatur (marine-API).
// Begge hentes for mange punkter i én forespørsel og mellomlagres i 1 time.
const SNOW_KEY = 'turvaer:snow:v1', SEA_KEY = 'turvaer:sea:v1', TTL = 36e5;

function cacheGet(k) { try { const c = JSON.parse(localStorage.getItem(k)); return c && c.t > Date.now() - TTL ? c : null; } catch { return null; } }
function cacheSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ok */ } }
const R = Math.PI / 180;
const dist = (a, b, c, d) => { const x = (d - b) * R * Math.cos((a + c) / 2 * R), y = (c - a) * R; return Math.sqrt(x * x + y * y) * 6371; };
const sig = (pts) => pts.map((p) => p.id).join(',');

async function multi(base, pts, extra) {
  const out = [];
  for (let i = 0; i < pts.length; i += 40) {
    const part = pts.slice(i, i + 40);
    const url = `${base}?latitude=${part.map((p) => p.la.toFixed(4)).join(',')}&longitude=${part.map((p) => p.lo.toFixed(4)).join(',')}&timezone=GMT${extra}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    out.push(...(Array.isArray(j) ? j : [j]));
  }
  return out;
}
const times = (h) => h.time.map((t) => Date.parse(t + 'Z'));

// points: [{id, la, lo}] → { [id]: { t:[ms], sd:[cm], sf:[cm] } }
export async function loadSnow(points, force = false) {
  const c = !force && cacheGet(SNOW_KEY);
  if (c && c.sig === sig(points)) return c.d;
  const res = await multi('https://api.open-meteo.com/v1/forecast', points, '&hourly=snow_depth,snowfall&past_days=2&forecast_days=7&models=icon_seamless');
  const d = {};
  res.forEach((j, i) => {
    if (!j || !j.hourly) return;
    d[points[i].id] = { t: times(j.hourly), sd: j.hourly.snow_depth.map((v) => (v == null ? null : Math.round(v * 1000) / 10)), sf: j.hourly.snowfall.map((v) => v || 0), el: j.elevation };
  });
  cacheSet(SNOW_KEY, { t: Date.now(), sig: sig(points), d });
  return d;
}

// points: [{id, la, lo}] → { [id]: { t:[ms], sst:[°C], km } } – bare der modellen har sjø innen 6 km
export async function loadSea(points, force = false) {
  const c = !force && cacheGet(SEA_KEY);
  if (c && c.sig === sig(points)) return c.d;
  let res;
  try { res = await multi('https://marine-api.open-meteo.com/v1/marine', points, '&hourly=sea_surface_temperature&forecast_days=4&cell_selection=sea'); }
  catch { res = await multi('https://marine-api.open-meteo.com/v1/marine', points, '&hourly=sea_surface_temperature&forecast_days=4'); }
  const d = {};
  res.forEach((j, i) => {
    if (!j || !j.hourly || !j.hourly.sea_surface_temperature) return;
    const p = points[i], k = dist(p.la, p.lo, j.latitude, j.longitude);
    if (k > 6 || !j.hourly.sea_surface_temperature.some((v) => v != null)) return;
    d[p.id] = { t: times(j.hourly), sst: j.hourly.sea_surface_temperature, km: Math.round(k * 10) / 10 };
  });
  cacheSet(SEA_KEY, { t: Date.now(), sig: sig(points), d });
  return d;
}

function idx(t, ms) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < t.length; i++) { const d = Math.abs(t[i] - ms); if (d < bd) { bd = d; best = i; } }
  return bd <= 3 * 36e5 ? best : -1;
}
// snødybde (cm), nysnø siste 24 t og neste 24 t (cm) ved tidspunktet
export function snowAt(s, date) {
  if (!s) return null;
  const i = idx(s.t, date.valueOf()); if (i < 0 || s.sd[i] == null) return null;
  let past = 0, next = 0;
  for (let k = Math.max(0, i - 23); k <= i; k++) past += s.sf[k];
  for (let k = i + 1; k <= Math.min(s.sf.length - 1, i + 24); k++) next += s.sf[k];
  return { cm: Math.max(0, Math.round(s.sd[i])), fresh: Math.round(past * 10) / 10, coming: Math.round(next * 10) / 10 };
}
export function seaAt(s, date) {
  if (!s) return null;
  const i = idx(s.t, date.valueOf()); if (i < 0) return null;
  let v = s.sst[i];
  if (v == null) v = s.sst.find((x) => x != null);
  return v == null ? null : { c: Math.round(v * 10) / 10, km: s.km };
}

// Ett punkt (f.eks. trykket i kartet), uten mellomlagring
export async function loadSnowOne(p) {
  const [j] = await multi('https://api.open-meteo.com/v1/forecast', [p], '&hourly=snow_depth,snowfall&past_days=2&forecast_days=7&models=icon_seamless');
  return j && j.hourly ? { t: times(j.hourly), sd: j.hourly.snow_depth.map((v) => (v == null ? null : Math.round(v * 1000) / 10)), sf: j.hourly.snowfall.map((v) => v || 0), el: j.elevation } : null;
}
