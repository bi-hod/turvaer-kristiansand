// Lysløyper i hele Agder fra OpenStreetMap (Overpass API).
// Henter én gang for hele fylket og mellomlagrer i 7 dager.
// Med: skiløyper merket lit=yes, stier/traktorveier merket lit=yes,
// og veier/ruter som heter noe med «lysløype».
const KEY = 'turvaer:lys:v1', TTL = 7 * 864e5;
const URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const BB = '57.95,6.15,59.45,9.3';
const Q = `[out:json][timeout:60];(
way["piste:type"="nordic"]["lit"="yes"](${BB});
way["highway"~"^(path|track)$"]["lit"="yes"](${BB});
way["name"~"[Ll]ysløype"](${BB});
relation["piste:type"="nordic"]["lit"="yes"](${BB});
relation["route"]["name"~"[Ll]ysløype"](${BB});
);out geom;`;

const R = Math.PI / 180;
export function kmBetween(la1, lo1, la2, lo2) {
  const x = (lo2 - lo1) * R * Math.cos((la1 + la2) / 2 * R), y = (la2 - la1) * R;
  return Math.sqrt(x * x + y * y) * 6371;
}
const r5 = (v) => Math.round(v * 1e5) / 1e5;

function parse(j) {
  const ways = new Map(), relName = new Map();
  for (const el of j.elements || []) {
    if (el.type === 'relation') {
      const nm = el.tags && el.tags.name;
      for (const m of el.members || []) {
        if (m.type !== 'way' || !m.geometry) continue;
        if (!ways.has(m.ref)) ways.set(m.ref, { g: m.geometry, name: null });
        if (nm && !relName.has(m.ref)) relName.set(m.ref, nm);
      }
    } else if (el.type === 'way' && el.geometry) {
      ways.set(el.id, { g: el.geometry, name: (el.tags && el.tags.name) || null, ski: el.tags && el.tags['piste:type'] === 'nordic' });
    }
  }
  const feats = [];
  for (const [id, w] of ways) {
    const c = w.g.filter(Boolean).map((p) => [r5(p.lon), r5(p.lat)]);
    if (c.length < 2) continue;
    let len = 0;
    for (let i = 1; i < c.length; i++) len += kmBetween(c[i - 1][1], c[i - 1][0], c[i][1], c[i][0]);
    const name = relName.get(id) || w.name || '';
    feats.push({ type: 'Feature', properties: { id, name, len: Math.round(len * 1000) / 1000 }, geometry: { type: 'LineString', coordinates: c } });
  }
  return { type: 'FeatureCollection', features: feats };
}

// Grupperer biter til løyper: samme navn innen 4 km, eller navnløse biter som henger sammen (innen 150 m)
export function groupLys(fc) {
  const fs = fc.features.map((f) => {
    const c = f.geometry.coordinates;
    let s0 = 0, s1 = 0;
    for (const p of c) { s0 += p[0]; s1 += p[1]; }
    return { f, lo: s0 / c.length, la: s1 / c.length };
  });
  const parent = fs.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ends = (f) => { const c = f.geometry.coordinates; return [c[0], c[c.length - 1]]; };
  for (let i = 0; i < fs.length; i++) {
    for (let j = i + 1; j < fs.length; j++) {
      const a = fs[i], b = fs[j];
      if (Math.abs(a.la - b.la) > .05 || Math.abs(a.lo - b.lo) > .1) continue;
      let join = false;
      if (a.f.properties.name && a.f.properties.name === b.f.properties.name) join = kmBetween(a.la, a.lo, b.la, b.lo) < 4;
      if (!join) {
        outer: for (const p of ends(a.f)) for (const q of b.f.geometry.coordinates) if (kmBetween(p[1], p[0], q[1], q[0]) < .15) { join = true; break outer; }
        if (!join) for (const p of ends(b.f)) { for (const q of a.f.geometry.coordinates) if (kmBetween(p[1], p[0], q[1], q[0]) < .15) { join = true; break; } if (join) break; }
      }
      if (join) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  fs.forEach((x, i) => {
    const k = find(i);
    if (!groups.has(k)) groups.set(k, { names: {}, len: 0, pts: [], w: 180, s: 90, e: -180, n: -90 });
    const g = groups.get(k);
    const nm = x.f.properties.name;
    if (nm) g.names[nm] = (g.names[nm] || 0) + x.f.properties.len;
    g.len += x.f.properties.len;
    for (const p of x.f.geometry.coordinates) {
      g.pts.push(p);
      g.w = Math.min(g.w, p[0]); g.e = Math.max(g.e, p[0]); g.s = Math.min(g.s, p[1]); g.n = Math.max(g.n, p[1]);
    }
  });
  return [...groups.values()].filter((g) => g.len >= .4).map((g, i) => {
    const nm = Object.entries(g.names).sort((a, b) => b[1] - a[1])[0];
    let name = nm ? nm[0] : '';
    if (name && !/lysløype/i.test(name)) name += ' (lysløype)';
    // punktet nærmest midten av utstrekningen, så «Sol og vind her» havner på selve løypa
    const cx = (g.w + g.e) / 2, cy = (g.s + g.n) / 2;
    let best = g.pts[0], bd = Infinity;
    for (const p of g.pts) { const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2; if (d < bd) { bd = d; best = p; } }
    const step = Math.max(1, Math.floor(g.pts.length / 60));
    return { i, name: name || 'Opplyst løype', named: !!name, km: Math.round(g.len * 10) / 10, la: best[1], lo: best[0], b: [g.w, g.s, g.e, g.n], pts: g.pts.filter((_, k) => k % step === 0) };
  });
}

export function nearestLys(groups, la, lo) {
  let best = null;
  for (const g of groups) {
    if (Math.abs(g.la - la) > .3 || Math.abs(g.lo - lo) > .6) continue;
    for (const p of g.pts) { const d = kmBetween(la, lo, p[1], p[0]); if (!best || d < best.d) best = { g, d }; }
  }
  return best;
}

export async function loadLys(force = false) {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(KEY)); } catch { /* ok */ }
  if (cached && cached.t > Date.now() - TTL && !force) return cached.fc;
  for (const u of URLS) {
    try {
      const r = await fetch(`${u}?data=${encodeURIComponent(Q)}`);
      if (!r.ok) continue;
      const fc = parse(await r.json());
      try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), fc })); } catch { /* for stort – bruk uten lagring */ }
      return fc;
    } catch { /* prøv neste */ }
  }
  if (cached) return cached.fc;
  throw new Error('Overpass utilgjengelig');
}
