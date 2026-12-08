// Luftkvalitet: MET Norway Airqualityforecast 0.1 (samme modell som "Luftkvalitet i Norge").
// Hentes direkte fra nettleseren og mellomlagres minst 30 minutter.
const URL0 = 'https://api.met.no/weatherapi/airqualityforecast/0.1/';
const MIN = 30 * 60 * 1000;
export const AQI_LEVELS = ['Lite', 'Moderat', 'Mye', 'Svært mye'];
export const AQI_COLORS = ['#3f9f41', '#e0b300', '#d2452b', '#7b2a8c'];

export async function loadAir(la, lo) {
  const k = `aq:${la.toFixed(3)},${lo.toFixed(3)}`, now = Date.now();
  let c = null;
  try { c = JSON.parse(localStorage.getItem(k)); } catch { /* ok */ }
  if (c && c.exp > now) return c;
  try {
    const r = await fetch(`${URL0}?lat=${la.toFixed(3)}&lon=${lo.toFixed(3)}&areaclass=grunnkrets`);
    if (!r.ok) throw new Error('AQ ' + r.status);
    const j = await r.json();
    const ts = (j.data && j.data.time || []).map((t) => {
      const v = t.variables || {};
      const g = (n) => (v[n] && typeof v[n].value === 'number' ? v[n].value : null);
      return [Date.parse(t.from), g('AQI'), g('pm25_concentration'), g('pm10_concentration'), g('no2_concentration')];
    }).filter((x) => x[1] != null);
    if (!ts.length) throw new Error('AQ tom');
    const place = j.meta && j.meta.location && j.meta.location.name;
    const exp = Math.max(Date.parse(r.headers.get('Expires') || '') || 0, now + MIN);
    const v = { exp, ts, place };
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ok */ }
    return v;
  } catch (e) { if (c) return c; throw e; }
}

export function airAt(aq, date) {
  if (!aq || !aq.ts) return null;
  const t = date.valueOf();
  let best = null, bd = Infinity;
  for (const r of aq.ts) { const d = Math.abs(r[0] + 1800e3 - t); if (d < bd) { bd = d; best = r; } }
  if (!best || bd > 3 * 3600e3) return null;
  const lvl = Math.min(3, Math.max(0, Math.floor(best[1]) - 1));
  return { aqi: best[1], lvl, label: AQI_LEVELS[lvl], color: AQI_COLORS[lvl], pm25: best[2], pm10: best[3], no2: best[4] };
}
