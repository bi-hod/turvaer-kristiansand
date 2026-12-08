// Værdata fra Meteorologisk institutt (MET Norway) – Locationforecast 2.0 compact.
// Samme data som Yr. Lisens: CC BY 4.0. https://api.met.no/
// Nettleseren sender Origin-header som identifikasjon (tillatt for nettsider med lite trafikk).
// Vi mellomlagrer hvert varsel til Expires-tidspunktet, minst 30 min (METs krav i Norden),
// og sender ingen egne headere (det ville utløst CORS-preflight, som MET ikke støtter).
const BASE = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const MIN_CACHE = 30 * 60 * 1000;
const mem = new Map();

const key = (la, lo) => `met:${la.toFixed(3)},${lo.toFixed(3)}`;
function readCache(k) {
  if (mem.has(k)) return mem.get(k);
  try { const v = JSON.parse(localStorage.getItem(k)); if (v) mem.set(k, v); return v; } catch { return null; }
}
function writeCache(k, v) {
  mem.set(k, v);
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ }
}

async function fetchOne(la, lo, force) {
  const k = key(la, lo), cached = readCache(k), now = Date.now();
  if (cached && cached.exp > now && !force) return { ...cached, fresh: true };
  try {
    const r = await fetch(`${BASE}?lat=${la.toFixed(3)}&lon=${lo.toFixed(3)}`);
    if (!r.ok) throw new Error('MET ' + r.status);
    const j = await r.json();
    let exp = Date.parse(r.headers.get('Expires') || '') || 0;
    exp = Math.max(exp, now + MIN_CACHE);
    const ts = j.properties.timeseries.map(t => {
      const i = t.data.instant.details, n1 = t.data.next_1_hours, n6 = t.data.next_6_hours, n12 = t.data.next_12_hours;
      const pr = n1 ? n1.details.precipitation_amount : n6 ? n6.details.precipitation_amount / 6 : 0;
      const sym = (n1 || n6 || n12)?.summary?.symbol_code || '';
      return [Date.parse(t.time), i.wind_from_direction, i.wind_speed, i.air_temperature, i.cloud_area_fraction, pr, sym];
    });
    const v = { exp, upd: j.properties.meta.updated_at, got: now, ts };
    writeCache(k, v);
    return { ...v, fresh: true };
  } catch (e) {
    if (cached) return { ...cached, fresh: false };
    throw e;
  }
}

// Henter varsel for en liste punkter, maks 3 samtidig. onEach kalles etter hvert svar.
export async function loadForecasts(points, onEach, force = false) {
  const out = {}, queue = [...points];
  let ok = 0, fail = 0;
  async function worker() {
    while (queue.length) {
      const p = queue.shift();
      try { out[p.id] = await fetchOne(p.la, p.lo, force); ok++; }
      catch { fail++; }
      onEach && onEach(out);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { data: out, ok, fail };
}

// Værverdier for et tidspunkt: nærmeste tidssteg (timesoppløsning første ~2,5 døgn, deretter 6 t)
export function wxAt(fc, date) {
  if (!fc || !fc.ts || !fc.ts.length) return null;
  const t = date.valueOf(), ts = fc.ts;
  if (t < ts[0][0] - 3600e3 || t > ts[ts.length - 1][0] + 6 * 3600e3) return null;
  let best = ts[0], bd = Infinity;
  for (const r of ts) { const dd = Math.abs(r[0] - t); if (dd < bd) { bd = dd; best = r; } else if (r[0] > t) break; }
  return { wd: best[1], ws: best[2], temp: best[3], cloud: best[4], pr: best[5], sym: best[6] };
}

export function lastTime(fc) { return fc && fc.ts && fc.ts.length ? fc.ts[fc.ts.length - 1][0] : 0; }

const SYM = [['clearsky', 'Klarvær'], ['fair', 'Lettskyet'], ['partlycloudy', 'Delvis skyet'], ['cloudy', 'Skyet'], ['fog', 'Tåke'],
  ['heavyrainshowers', 'Kraftige regnbyger'], ['lightrainshowers', 'Lette regnbyger'], ['rainshowers', 'Regnbyger'],
  ['heavyrain', 'Kraftig regn'], ['lightrain', 'Lett regn'], ['rain', 'Regn'], ['lightsleet', 'Lett sludd'], ['sleet', 'Sludd'],
  ['heavysnow', 'Kraftig snø'], ['lightsnow', 'Lett snø'], ['snowshowers', 'Snøbyger'], ['snow', 'Snø'], ['thunder', 'Torden']];
export function symText(s) {
  if (!s) return '';
  const base = s.replace(/_(day|night|polartwilight)$/, '');
  if (base.includes('thunder')) return 'Torden';
  const hit = SYM.find(([k]) => base.startsWith(k));
  return hit ? hit[1] : base;
}
