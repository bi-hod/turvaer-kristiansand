// Stedsnavn fra Kartverket (Sentralt stedsnavnregister, åpent API uten nøkkel).
const API = 'https://ws.geonorge.no/stedsnavn/v1';
const pick = (n) => ({
  name: (n.stedsnavn && n.stedsnavn[0] && (n.stedsnavn[0]['skrivemåte'] || n.stedsnavn[0].skrivemate)) || '',
  type: n.navneobjekttype || '',
  kommune: (n.kommuner || []).map((k) => k.kommunenavn).filter(Boolean).join(', '),
  lat: n.representasjonspunkt ? n.representasjonspunkt.nord : null,
  lon: n.representasjonspunkt ? (n.representasjonspunkt['øst'] ?? n.representasjonspunkt.ost) : null,
  dist: n.meterFraPunkt ?? null
});

// Søk etter stedsnavn i Agder (fylke 42)
export async function searchPlaces(q) {
  const u = `${API}/navn?sok=${encodeURIComponent(q)}&fuzzy=true&fylkesnummer=42&utkoordsys=4258&treffPerSide=8&side=1`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('Stedsnavn ' + r.status);
  const j = await r.json();
  return (j.navn || []).map(pick).filter((x) => x.name && x.lat != null && x.lon != null);
}

// Nærmeste navn rundt et punkt
export async function reversePlace(lat, lon) {
  const u = `${API}/punkt?nord=${lat.toFixed(5)}&ost=${lon.toFixed(5)}&koordsys=4258&radius=500&utkoordsys=4258&treffPerSide=10&side=1`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('Stedsnavn ' + r.status);
  const j = await r.json();
  const all = (j.navn || []).map(pick).filter((x) => x.name);
  all.sort((a, b) => (a.dist ?? 9e9) - (b.dist ?? 9e9));
  return all[0] || null;
}
