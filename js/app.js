import { SPOTS, AREAS, CENTER } from './spots.js';
import { sunPos, dayInfo } from './sun.js';
import { loadForecasts, wxAt, lastTime, symText } from './weather.js';
import { ensure, pointShadow, buildGrid, heightAt, DEM_URL } from './dem.js';
import { searchPlaces, reversePlace } from './places.js';
import { UT_TOURS, MORE_TIPS } from './ut.js';
import { loadAir, airAt } from './air.js';
import { loadSnow, loadSea, loadSnowOne, snowAt, seaAt } from './snow.js';
import { loadLys, groupLys, nearestLys, kmBetween } from './lys.js';

const $ = (id) => document.getElementById(id);
const R = Math.PI / 180;
const DIRS = ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'];
const DAYN = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const pad = (n) => String(n).padStart(2, '0');
const ds = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtH = (h) => { const m = Math.round(h * 60); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; };
const num = (v, d = 1) => v.toFixed(d).replace('.', ',');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inSec = (a, [a1, a2]) => (a1 <= a2 ? a >= a1 && a <= a2 : a >= a1 || a <= a2);
const dirName = (d) => DIRS[Math.round(((d % 360) + 360) % 360 / 45) % 8];
function km(a, b, c, d) { const x = (d - b) * R * Math.cos((a + c) / 2 * R), y = (c - a) * R; return Math.sqrt(x * x + y * y) * 6371; }
const walk = (s) => { if (s.auto) return { k: 0, m: 0 }; const k = km(s.pla, s.plo, s.la, s.lo) * 1.35; return { k, m: Math.max(1, Math.round(k / 4.5 * 60 + (s.up || 0) / 10)) }; };

/* ---------- mine steder (lagret på telefonen) ---------- */
const autoSpot = (o) => ({ auto: true, a: o.a || '', t: o.t || 'Eget sted', p: '', pla: o.la, plo: o.lo, open: [0, 360], hor: 2, exp: [[0, 360]], ef: 1, lee: 1, grill: 'ukjent', bad: false, ter: '', uu: false, tip: '', ...o });
let MINE = [];
try { MINE = JSON.parse(localStorage.getItem('turvaer:mine') || '[]'); } catch { MINE = []; }
for (const m of MINE) SPOTS.push(autoSpot(m));
const saveMine = () => { try { localStorage.setItem('turvaer:mine', JSON.stringify(MINE)); } catch { /* ok */ } };
let TMP = null; // punkt valgt i kartet
const getSpot = (id) => (id === 'tmp' ? TMP : SPOTS.find((x) => x.id === id));

/* ---------- tilstand ---------- */
const now0 = new Date();
const st = { date: ds(now0), hour: clampHour(now0.getHours() + Math.round(now0.getMinutes() / 15) / 4), mode: 'best', act: 'tur', maxWalk: 20,
  manual: false, mwd: 225, mws: 4, base: 'topo', is3d: true, bld: true, trails: true, lys: true, me: null, area: 'alle', utArea: 'Alle' };
try { Object.assign(st, JSON.parse(localStorage.getItem('turvaer:v2') || '{}'), { date: st.date, hour: st.hour, me: null }); } catch { /* ok */ }
function clampHour(h) { return Math.min(23, Math.max(5, h)); }
const save = () => { try { const { mode, act, maxWalk, manual, mwd, mws, base, is3d, bld, trails, lys } = st; localStorage.setItem('turvaer:v2', JSON.stringify({ mode, act, maxWalk, manual, mwd, mws, base, is3d, bld, trails, lys })); } catch { /* ok */ } };
function mk(h, dateStr = st.date) { const [y, m, d] = dateStr.split('-').map(Number); return new Date(y, m - 1, d, 0, Math.round(h * 60)); }

let FC = {};          // værvarsel per spot-id (+ 'center')
let fcState = 'loading'; // loading | ok | partial | fail
let demTick = 0; // øker når nye høydefliser er lastet
const AQS = {}; // luftkvalitet per sted
let AQ = null; // luftkvalitet sentrum

/* ---------- beregninger ---------- */
const viewC = () => { if (map && mapReady) { const c = map.getCenter(); return { la: c.lat, lo: c.lng }; } return CENTER; };
// Mellomlager for terrengskygge per sted og solposisjon (tømmes når nye høydedata kommer)
let shCache = {}, shTick = -1;
function terrShadow(s, p) {
  if (shTick !== demTick) { shCache = {}; shTick = demTick; }
  const k = `${s.id}|${Math.round(p.az)}|${Math.round(p.alt * 2)}`;
  if (k in shCache) return shCache[k];
  const v = pointShadow(s.lo, s.la, p.az, p.alt) === true;
  return (shCache[k] = v);
}
function sunAt(s, h) {
  const p = sunPos(mk(h), s.la, s.lo);
  if (p.alt <= -0.833) return { v: 0, k: 'Mørkt', c: '#5d6b72', p };
  if (p.alt <= 0.5) return { v: 0, k: 'Skumring', c: '#8a9aa2', p };
  let v = 0, k = 'Skygge', c = '#8a9aa2';
  const terr = terrShadow(s, p);
  if (terr) k = 'Skygge fra terreng';
  else if (inSec(p.az, s.open) && p.alt > s.hor) { v = 1; k = 'Sol'; c = '#f2b705'; }
  else if (inSec(p.az, s.open) && p.alt > s.hor - 4) { v = .5; k = 'Halvskygge'; c = '#f7dd85'; }
  const w = wx(s, h);
  if (w && v > 0 && w.cloud != null) {
    if (w.cloud >= 85) { v *= .2; k = 'Overskyet'; c = '#b9c3c8'; }
    else if (w.cloud >= 50) { v *= .6; k = v >= .5 ? 'Delvis sol' : 'Halvskygge'; c = '#f7dd85'; }
  }
  return { v, k, c, p };
}
function wx(s, h) { return st.manual ? null : wxAt(FC[s.id], mk(h)); }
// Le fra terrenget: hvor høyt stiger terrenget mot vinden innen 2,4 km?
const SH = {};
function shelter(s, wd) {
  const k = s.id + ':' + Math.round(wd / 15);
  if (SH[k] != null) return SH[k];
  const h0 = heightAt(s.lo, s.la); if (h0 == null) return .8;
  const mLat = 111320, mLon = 111320 * Math.cos(s.la * R);
  let m = -90, ok = true;
  for (let d = 150; d <= 2400; d += 150) {
    const h = heightAt(s.lo + Math.sin(wd * R) * d / mLon, s.la + Math.cos(wd * R) * d / mLat);
    if (h == null) { ok = false; break; }
    m = Math.max(m, Math.atan2(h - h0, d) / R);
  }
  const f = m > 10 ? .25 : m > 6 ? .4 : m > 3 ? .6 : m > 1 ? .8 : 1;
  if (ok) SH[k] = f;
  return f;
}
function windAt(s, h) {
  const w = wx(s, h);
  const wd = w ? w.wd : st.mwd, ws = w ? w.ws : st.mws;
  if (s.auto) { const f = shelter(s, wd); return { eff: ws * f, ws, wd, open: f > .7, src: w ? 'met' : 'manuell', w, f }; }
  const open = s.exp.some((r) => inSec(wd, r));
  return { eff: ws * (open ? s.ef : s.lee), ws, wd, open, src: w ? 'met' : 'manuell', w };
}
const windWord = (e) => (e < 2 ? 'stille' : e < 5 ? 'lett bris' : e < 8 ? 'friskt' : 'mye vind');
/* ---------- snø, ski og vanntemperatur (Open-Meteo) ---------- */
let SNOW = {}, SEA = {}, extraState = 'idle';
async function loadExtras(force) {
  const fixed = SPOTS.filter((s) => !s.auto).map((s) => ({ id: s.id, la: s.la, lo: s.lo }));
  const sea = SPOTS.filter((s) => s.sea).map((s) => ({ id: s.id, la: s.la, lo: s.lo }));
  extraState = 'loading';
  const [a, b] = await Promise.allSettled([loadSnow(fixed, force), loadSea(sea, force)]);
  if (a.status === 'fulfilled') Object.assign(SNOW, a.value);
  if (b.status === 'fulfilled') SEA = b.value;
  extraState = a.status === 'fulfilled' ? 'ok' : 'fail';
  renderSoon();
}
const snowOf = (s, h) => snowAt(SNOW[s.id], mk(h));
const seaOf = (s, h) => seaAt(SEA[s.id], mk(h));
function skiScore(s, h) {
  const su = sunAt(s, h), wi = windAt(s, h), wk = walk(s), w = wi.w, sn = snowOf(s, h);
  if (!sn) return null;
  const d = sn.cm, snowF = d < 5 ? 0 : d < 15 ? .3 : d < 30 ? .65 : d < 50 ? .85 : 1;
  const temp = w ? w.temp : 0, tF = temp <= -1 ? 1 : temp <= .5 ? .85 : temp <= 2 ? .55 : .3;
  let t = snowF * 62 * tF + 14 * Math.max(0, 1 - wi.eff / 10) + (s.ski ? 12 : 0) + (sn.fresh >= 3 ? 6 : 0) + su.v * 6;
  if (w && w.pr > .2 && temp > .5) t *= .45;
  if (su.k === 'Mørkt' || su.k === 'Skumring') t *= s.lys ? .95 : .7;
  if (snowF === 0) t = Math.min(t, 8);
  return { t: Math.max(0, Math.min(100, Math.round(t))), su, wi, wk, w, sn };
}
function score(s, h, mode) {
  if (mode === 'ski') return skiScore(s, h);
  if (mode === 'grill' && s.grill === 'nei') return null;
  if (mode === 'bad' && !s.bad) return null;
  const su = sunAt(s, h), wi = windAt(s, h), wk = walk(s), w = wi.w;
  let wp = 35 * Math.max(0, 1 - wi.eff / 9);
  if (mode === 'grill') wp = wi.eff <= 5 ? 35 : Math.max(0, 35 - (wi.eff - 5) * 8);
  const walkP = s.auto ? 10 : 20 * Math.max(0, 1 - wk.m / 40);
  let t = mode === 'bad' ? su.v * 55 + wp * .8 + walkP : su.v * 45 + wp + walkP;
  if (su.k === 'Mørkt' || su.k === 'Skumring') t *= s.lys ? .8 : .35;
  if (w && w.pr > .2) t -= Math.min(30, 12 + w.pr * 8);
  if (mode === 'bad' && w && w.temp < 15) t -= (15 - w.temp) * 2;
  const sea = mode === 'bad' ? seaOf(s, h) : null;
  if (sea) t += Math.max(-15, Math.min(15, (sea.c - 17) * 2));
  return { t: Math.max(0, Math.min(100, Math.round(t))), su, wi, wk, w, sea };
}
function bestWin(s, mode) {
  let best = null;
  for (let h = 7; h <= 21; h += .5) {
    let sum = 0, n = 0;
    for (let k = 0; k <= 2; k += .5) { const sc = score(s, h + k, mode); if (!sc) return null; sum += sc.t; n++; }
    if (!best || sum / n > best.v) best = { h, v: Math.round(sum / n) };
  }
  return best;
}

/* ---------- kart ---------- */
const TOPO = 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png';
const GRAY = 'https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/default/webmercator/{z}/{y}/{x}.png';
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const BASES = { topo: 'Topo', gray: 'Gråtone', osm: 'OSM' };
let map = null, mapReady = false, markers = {}, meMarker = null;

function hasWebGL() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

function initMap() {
  if (!window.maplibregl || !hasWebGL()) { $('mapMsg').textContent = 'Kartet krever WebGL, som ikke er tilgjengelig her. Listen under fungerer likevel.'; return; }
  const style = {
    version: 8,
    sources: {
      topo: { type: 'raster', tiles: [TOPO], tileSize: 256, maxzoom: 18, attribution: '© <a href="https://www.kartverket.no/">Kartverket</a>' },
      gray: { type: 'raster', tiles: [GRAY], tileSize: 256, maxzoom: 18, attribution: '© <a href="https://www.kartverket.no/">Kartverket</a>' },
      osm: { type: 'raster', tiles: [OSM], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
      dem: { type: 'raster-dem', tiles: [DEM_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Terreng: AWS Terrain Tiles' },
      demh: { type: 'raster-dem', tiles: [DEM_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 14 },
      walk: { type: 'geojson', data: walkLines() },
      lys: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'Lysløyper: © OpenStreetMap' },
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#cfdde3' } },
      ...Object.keys(BASES).map((k) => ({ id: 'base-' + k, type: 'raster', source: k, layout: { visibility: k === st.base ? 'visible' : 'none' } })),
      { id: 'hill', type: 'hillshade', source: 'demh', paint: { 'hillshade-shadow-color': '#0d2430', 'hillshade-highlight-color': '#fff6d8', 'hillshade-accent-color': '#0d2430', 'hillshade-exaggeration': .35, 'hillshade-illumination-anchor': 'map', 'hillshade-illumination-direction': 200 } },
      { id: 'buildings', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13, layout: { visibility: st.bld ? 'visible' : 'none' },
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#ece6da', 20, '#e2d9c8', 60, '#cfc3ad'],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, ['coalesce', ['get', 'render_height'], 6]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .94, 'fill-extrusion-vertical-gradient': true } },
      { id: 'trails', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11.5, layout: { visibility: st.trails ? 'visible' : 'none', 'line-cap': 'round' },
        filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]],
        paint: { 'line-color': ['match', ['get', 'class'], 'track', '#8a5a2b', '#c0392b'], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 16, 3], 'line-dasharray': [2, 1.5], 'line-opacity': .85 } },
      { id: 'lys-glow', type: 'line', source: 'lys', layout: { visibility: st.lys ? 'visible' : 'none', 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffd84a', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 15, 14], 'line-blur': ['interpolate', ['linear'], ['zoom'], 8, 2, 15, 8], 'line-opacity': .55 } },
      { id: 'lys', type: 'line', source: 'lys', layout: { visibility: st.lys ? 'visible' : 'none', 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#e0a100', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.6, 15, 4] } },
      { id: 'walk', type: 'line', source: 'walk', paint: { 'line-color': '#14232b', 'line-width': 2.5, 'line-dasharray': [1.5, 1.5], 'line-opacity': .75 } }
    ],
    sky: skyFor(10),
    light: { anchor: 'map', position: [1.3, 200, 50], color: '#ffffff', intensity: .45 }
  };
  const b = AREAS.alle.b;
  map = new maplibregl.Map({ container: 'map', style, bounds: [[b[0], b[1]], [b[2], b[3]]], fitBoundsOptions: { padding: 20 }, pitch: st.is3d ? 55 : 0, bearing: st.is3d ? -15 : 0,
    maxPitch: 75, antialias: false, attributionControl: { compact: true }, dragRotate: true, touchPitch: true, fadeDuration: 150 });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  map.touchZoomRotate.enableRotation();
  let baseErr = 0;
  map.on('error', (e) => {
    if (e && e.sourceId && e.sourceId === st.base && st.base !== 'osm' && ++baseErr > 6) { baseErr = 0; setBase('osm'); }
  });
  map.on('load', () => {
    mapReady = true; $('mapMsg').hidden = true;
    if (st.is3d) map.setTerrain({ source: 'dem', exaggeration: 1.5 });
    addMarkers(); drawAll(); onZoom(); initLys(); window.__map = map;
  });
  map.on('zoom', onZoom);
  map.on('click', (e) => {
    showHits([]);
    let name;
    if (st.lys && map.getLayer('lys')) {
      const p = e.point, hit = map.queryRenderedFeatures([[p.x - 8, p.y - 8], [p.x + 8, p.y + 8]], { layers: ['lys', 'lys-glow'] })[0];
      if (hit) { const n = hit.properties.name; name = n ? (/lysløype/i.test(n) ? n : `${n} (lysløype)`) : 'Opplyst løype'; }
    }
    openPoint(e.lngLat.lng, e.lngLat.lat, name);
  });
  map.on('moveend', () => { const vc = viewC(), p = sunPos(mk(st.hour), vc.la, vc.lo); if (p.alt > 0) requestShade(); drawSunline(); drawDial(); clearTimeout(demT); demT = setTimeout(loadDemNear, 600); });
  let rotRaf = 0;
  map.on('rotate', () => { if (rotRaf) return; rotRaf = requestAnimationFrame(() => { rotRaf = 0; drawDial(); }); });
}
function onZoom() { if (map) $('map').classList.toggle('hide-names', map.getZoom() < 10.2); }
function walkLines() {
  return { type: 'FeatureCollection', features: SPOTS.map((s) => ({ type: 'Feature', properties: { id: s.id }, geometry: { type: 'LineString', coordinates: [[s.plo, s.pla], [s.lo, s.la]] } })) };
}
function skyFor(alt) {
  if (alt <= -6) return { 'sky-color': '#0b1a2a', 'horizon-color': '#1d3346', 'fog-color': '#0e1c26', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .7 };
  if (alt <= 6) return { 'sky-color': '#3d5f8c', 'horizon-color': '#f2a65a', 'fog-color': '#d7b08a', 'sky-horizon-blend': .7, 'horizon-fog-blend': .5, 'fog-ground-blend': .6 };
  return { 'sky-color': '#79b2de', 'horizon-color': '#e9f2f7', 'fog-color': '#e1ebf0', 'sky-horizon-blend': .5, 'horizon-fog-blend': .5, 'fog-ground-blend': .6 };
}
function setBase(k) {
  st.base = k; save(); $('tBase').textContent = 'Kart: ' + BASES[k];
  if (!mapReady) return;
  for (const b of Object.keys(BASES)) map.setLayoutProperty('base-' + b, 'visibility', b === k ? 'visible' : 'none');
  drawAll();
}
function addMarker(s) {
  if (!s.auto) {
    const pk = document.createElement('div'); pk.className = 'pk'; pk.textContent = 'P'; pk.title = s.p;
    new maplibregl.Marker({ element: pk }).setLngLat([s.plo, s.pla]).addTo(map);
  }
  const el = document.createElement('div');
  el.className = 'mk' + (s.auto ? ' mine' : ''); el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', s.n);
  el.innerHTML = `<svg class="arr" viewBox="0 0 44 44"><g><line x1="22" y1="22" x2="22" y2="4" stroke="#1d5a78" stroke-width="3" stroke-linecap="round"/><path d="M16 9 L22 1 L28 9 Z" fill="#1d5a78"/></g></svg><div class="dot"></div><div class="nm">${esc(s.n.split(' – ')[0].replace('Songdalselva ved ', ''))}</div>`;
  el.addEventListener('click', (e) => { e.stopPropagation(); openSheet(s.id); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSheet(s.id); } });
  markers[s.id] = new maplibregl.Marker({ element: el }).setLngLat([s.lo, s.la]).addTo(map);
}
function addMarkers() { for (const s of SPOTS.filter((x) => !x.auto)) addMarker(s); for (const s of SPOTS.filter((x) => x.auto)) addMarker(s); }
function drawMarkers() {
  if (!mapReady) return;
  for (const s of SPOTS) {
    if (!markers[s.id]) continue;
    const sc = score(s, st.hour, 'best'), el = markers[s.id].getElement();
    el.querySelector('.dot').style.background = sc.su.c;
    el.classList.toggle('windy', sc.wi.eff > 7);
    const g = el.querySelector('.arr g'), len = Math.min(1, .35 + sc.wi.eff / 10);
    g.setAttribute('transform', `rotate(${(sc.wi.wd + 180) % 360} 22 22) translate(22 22) scale(${len}) translate(-22 -22)`);
    el.querySelector('.arr').style.opacity = sc.wi.eff < .5 ? 0 : 1;
  }
}

/* --- skygger fra terrenget --- */
let demT = 0;
let worker = null, shadeId = 0, shadeTimer = 0, shadeUrl = null, shadeCoords = {};
async function initDEM() {
  try { worker = new Worker('js/shadow-worker.js'); worker.onmessage = onShade; } catch (e) { console.warn('Worker', e); }
  await loadDemNear();
}
// Høydefliser for turområder nær kartutsnittet (maks 70 km unna), nærmeste først
const demDone = new Set();
let demBusy = false;
async function loadDemNear() {
  if (demBusy) return; demBusy = true;
  try {
    const c = viewC();
    const order = SPOTS.filter((s) => !demDone.has(s.id)).map((s) => ({ s, d: km(c.la, c.lo, s.la, s.lo) })).filter((r) => r.d < 70).sort((a, b) => a.d - b.d).map((r) => r.s);
    for (let i = 0; i < order.length; i += 4) {
      const part = order.slice(i, i + 4);
      await Promise.all(part.map((s) => ensure([s.lo - .14, s.la - .08, s.lo + .14, s.la + .08], 10)));
      part.forEach((s) => demDone.add(s.id));
      demTick++; renderSoon();
    }
  } finally { demBusy = false; }
}
function requestShade() {
  clearTimeout(shadeTimer);
  shadeTimer = setTimeout(async () => {
    if (!worker || !mapReady) return;
    const vc = viewC(), p = sunPos(mk(st.hour), vc.la, vc.lo);
    if (p.alt <= 0) return;
    const b = map.getBounds(), dx = (b.getEast() - b.getWest()) * .15, dy = (b.getNorth() - b.getSouth()) * .15;
    const id = ++shadeId;
    const g = await buildGrid([b.getWest() - dx, Math.max(-80, b.getSouth() - dy), b.getEast() + dx, Math.min(80, b.getNorth() + dy)], innerWidth < 700 ? 9 : 16);
    if (!g || id !== shadeId) return;
    const c = map.getCenter(), pc = sunPos(mk(st.hour), c.lat, c.lng);
    shadeCoords[id] = g.coords;
    worker.postMessage({ type: 'shade', id, W: g.W, H: g.H, h: g.h, ps: g.ps, maxH: g.maxH, az: pc.az, alt: pc.alt }, [g.h.buffer]);
  }, 250);
}
function onShade(e) {
  const { id, W, H, buf } = e.data;
  const coords = shadeCoords[id]; delete shadeCoords[id];
  if (id !== shadeId || !mapReady || !coords) return;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buf), W, H), 0, 0);
  cv.toBlob((blob) => {
    if (!blob || id !== shadeId) return;
    const url = URL.createObjectURL(blob);
    const src = map.getSource('shade');
    if (src) src.updateImage({ url, coordinates: coords });
    else {
      map.addSource('shade', { type: 'image', url, coordinates: coords });
      map.addLayer({ id: 'shade', type: 'raster', source: 'shade', paint: { 'raster-opacity': .85, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'buildings');
    }
    if (shadeUrl) setTimeout(((u) => () => URL.revokeObjectURL(u))(shadeUrl), 2000);
    shadeUrl = url;
  }, 'image/png');
}
function drawLight() {
  if (!mapReady) return;
  const vc = viewC(), p = sunPos(mk(st.hour), vc.la, vc.lo);
  const night = p.alt <= -0.833, dusk = p.alt < 4;
  map.setPaintProperty('hill', 'hillshade-illumination-direction', p.az);
  map.setPaintProperty('hill', 'hillshade-exaggeration', night ? .15 : Math.min(.75, .3 + (1 - Math.min(p.alt, 50) / 50) * .45));
  for (const k of Object.keys(BASES)) {
    map.setPaintProperty('base-' + k, 'raster-brightness-max', night ? .38 : dusk ? .8 : 1);
    map.setPaintProperty('base-' + k, 'raster-saturation', night ? -.5 : 0);
  }
  if (map.getLayer('shade')) map.setLayoutProperty('shade', 'visibility', p.alt > 0 ? 'visible' : 'none');
  try { map.setSky(skyFor(p.alt)); } catch { /* eldre motor */ }
  // Sollys på husveggene: lyset kommer fra solas retning og høyde
  map.setLight({ anchor: 'map', position: [1.3, p.az, Math.min(88, Math.max(8, 90 - p.alt))],
    color: night ? '#7d8fb0' : dusk ? '#ffd2a0' : '#fffaf0', intensity: night ? .2 : dusk ? .55 : .45 });
  if (p.alt > 0) requestShade();
}

/* --- solkompass --- */
function drawDial() {
  const [y, m, d] = st.date.split('-').map(Number), cx = 60, cy = 60, RR = 44, vc = viewC();
  let pts = [];
  for (let i = 0; i <= 1440; i += 10) {
    const p = sunPos(new Date(y, m - 1, d, 0, i), vc.la, vc.lo);
    if (p.alt > 0) { const r = RR * (90 - p.alt) / 90; pts.push(`${(cx + r * Math.sin(p.az * R)).toFixed(1)},${(cy - r * Math.cos(p.az * R)).toFixed(1)}`); }
  }
  const c = sunPos(mk(st.hour), vc.la, vc.lo), rc = RR * (90 - Math.max(c.alt, 0)) / 90;
  const brg = map ? map.getBearing() : 0;
  $('dial').innerHTML = `<circle cx="60" cy="60" r="58" fill="rgba(255,255,255,.93)"/><g transform="rotate(${-brg} 60 60)">
    <circle cx="60" cy="60" r="${RR}" fill="none" stroke="#c9d3d6"/><circle cx="60" cy="60" r="${RR * 2 / 3}" fill="none" stroke="#c9d3d6" stroke-dasharray="3 3"/>
    ${['N', 'Ø', 'S', 'V'].map((t, i) => `<text x="${cx + Math.sin(i * 90 * R) * 51}" y="${cy - Math.cos(i * 90 * R) * 51 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${t === 'N' ? '#d2452b' : '#566870'}" font-family="Barlow,sans-serif">${t}</text>`).join('')}
    ${pts.length ? `<polyline points="${pts.join(' ')}" fill="none" stroke="#f2b705" stroke-width="4" stroke-linecap="round"/>` : ''}
    ${c.alt > 0 ? `<circle cx="${cx + rc * Math.sin(c.az * R)}" cy="${cy - rc * Math.cos(c.az * R)}" r="7" fill="#f2b705" stroke="#fff" stroke-width="2.5"/>` : ''}</g>
    ${c.alt > 0 ? '' : '<text x="60" y="64" text-anchor="middle" font-size="12" font-weight="600" fill="#566870" font-family="Barlow,sans-serif">Sola er nede</text>'}`;
}

/* --- vindstriper --- */
const windCanvas = { el: null, ctx: null, parts: [], dirty: true, running: false };
function initWind() {
  const el = $('windfx'); windCanvas.el = el; windCanvas.ctx = el.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resize = () => { const r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); el.width = r.width * dpr; el.height = r.height * dpr; windCanvas.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); windCanvas.w = r.width; windCanvas.h = r.height; };
  new ResizeObserver(resize).observe(el); resize();
  for (let i = 0; i < 70; i++) windCanvas.parts.push({ x: Math.random(), y: Math.random(), a: Math.random() * 200, ph: Math.random() * 6 });
  if (reduce) return;
  let last = performance.now();
  const tick = (t) => {
    const dt = Math.min(50, t - last) / 1000; last = t;
    if (!document.hidden) stepWind(dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
// Vind tegnes som buede, flytende striper med hale (som et vindkart) – ikke rette skråstreker,
// som lett ble lest som regn. Ekte nedbør tegnes bare når MET melder nedbør midt i kartet.
function stepWind(dt) {
  const { ctx, w, h, parts } = windCanvas; if (!ctx || !w) return;
  const vc = viewC(); let near = null, nd = 1e9;
  for (const s of SPOTS) { const d = (s.la - vc.la) ** 2 + ((s.lo - vc.lo) * .53) ** 2; if (d < nd && FC[s.id]) { nd = d; near = s; } }
  const c = { id: near ? near.id : 'center', la: vc.la, lo: vc.lo, exp: [[0, 360]], ef: 1, lee: 1 };
  const wi = windAt(c, st.hour), wx0 = wi.w;
  ctx.clearRect(0, 0, w, h);
  const brg = map ? map.getBearing() : 0, to = ((wi.wd + 180 - brg) % 360) * R;
  const vx = Math.sin(to), vy = -Math.cos(to);
  // nedbør
  const pr = wx0 ? wx0.pr : 0, snow = wx0 && wx0.temp <= .5;
  if (pr > .1) {
    const n = Math.min(160, 25 + pr * 45);
    windCanvas.rain = windCanvas.rain || [];
    const drops = windCanvas.rain;
    while (drops.length < n) drops.push({ x: Math.random(), y: Math.random(), v: .7 + Math.random() * .6 });
    drops.length = Math.floor(n);
    const fall = snow ? 40 : 420, drift = vx * Math.min(1, wi.ws / 8) * (snow ? 30 : 90);
    ctx.lineCap = 'round';
    for (const d of drops) {
      d.y += fall * d.v * dt / h; d.x += drift * d.v * dt / w + (snow ? Math.sin((d.y * 20) + d.v * 6) * .0006 : 0);
      if (d.y > 1.02) { d.y = -.02; d.x = Math.random(); }
      if (d.x < -.02) d.x = 1.02; if (d.x > 1.02) d.x = -.02;
      const x = d.x * w, y = d.y * h;
      if (snow) { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(x, y, 1.6 * d.v, 0, 7); ctx.fill(); }
      else { ctx.strokeStyle = 'rgba(170,205,235,.75)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - drift * .03, y - 11 * d.v); ctx.stroke(); }
    }
  }
  if (wi.ws < .5) return;
  const sp = 14 + wi.ws * 7, maxAge = 220;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const p of parts) {
    if (!p.tr) p.tr = [];
    p.a += dt * 60;
    // svak slingring på tvers av vindretningen gir buede linjer
    const wob = Math.sin(p.a / 40 + p.ph) * .25;
    const dx = vx - vy * wob, dy = vy + vx * wob;
    p.x += dx * sp * dt / w; p.y += dy * sp * dt / h;
    p.f = (p.f || 0) + 1; if (p.f % 3 === 0 || !p.tr.length) { p.tr.push([p.x * w, p.y * h]); if (p.tr.length > 18) p.tr.shift(); } else p.tr[p.tr.length - 1] = [p.x * w, p.y * h];
    if (p.x < -.05 || p.x > 1.05 || p.y < -.05 || p.y > 1.05 || p.a > maxAge) { p.x = Math.random(); p.y = Math.random(); p.a = 0; p.ph = Math.random() * 6; p.tr = []; continue; }
    const life = Math.sin(Math.min(1, p.a / maxAge) * Math.PI) * Math.min(.5, .2 + wi.ws / 20);
    const t = p.tr;
    for (let k = 1; k < t.length; k++) {
      ctx.strokeStyle = `rgba(255,255,255,${(life * k / t.length).toFixed(3)})`;
      ctx.lineWidth = .6 + 1.4 * k / t.length;
      ctx.beginPath(); ctx.moveTo(t[k - 1][0], t[k - 1][1]); ctx.lineTo(t[k][0], t[k][1]); ctx.stroke();
    }
  }
}

/* ---------- panel ---------- */
function drawDays() {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const maxT = lastTime(FC.center) || (Date.now() + 8.5 * 864e5);
  let html = '';
  for (let i = 0; i < 10; i++) {
    const d = new Date(today); d.setDate(today.getDate() + i);
    if (i > 1 && d.valueOf() > maxT + 864e5) break;
    const lbl = i === 0 ? 'I dag' : i === 1 ? 'I morgen' : DAYN[d.getDay()][0].toUpperCase() + DAYN[d.getDay()].slice(1);
    html += `<button type="button" data-d="${ds(d)}" class="${ds(d) === st.date ? 'on' : ''}">${lbl}<small>${d.getDate()}.${d.getMonth() + 1}.</small></button>`;
  }
  $('days').innerHTML = html;
}
function drawSunline() {
  const vc = viewC(), [y, m, d] = st.date.split('-').map(Number), di = dayInfo(y, m, d, vc.la, vc.lo);
  $('sunline').innerHTML = di.rise === null ? '<span>Ingen sol denne dagen</span>'
    : `<span>Midt i kartet:</span><span>Soloppgang <b>${fmtH(di.rise)}</b></span><span>Solnedgang <b>${fmtH(di.set)}</b></span><span>Høyeste sol <b>${Math.round(di.max.alt)}°</b> kl. ${fmtH(di.max.h)}</span>`;
  return di;
}
function drawWxNow() {
  const fc = FC.center, w = fc ? wxAt(fc, new Date()) : null;
  const aq = airAt(AQ, new Date());
  $('wxNow').innerHTML = w ? `<b>${Math.round(w.temp)}°</b>${esc(symText(w.sym) || '')}<small>Vind ${num(w.ws)} m/s ${dirName(w.wd)}${aq ? ` · Luft: ${aq.label.toLowerCase()}` : ''}<span class="wide"> · Sentrum</span></small>`
    : fcState === 'loading' ? 'Henter vær …' : '<small>Ingen værdata</small>';
  const sum = $('wxsrcSum');
  if (st.manual) sum.textContent = `Egen vind: ${num(st.mws)} m/s fra ${dirName(st.mwd)} (varselet er slått av)`;
  else if (fcState === 'loading') sum.textContent = 'Værdata: henter fra Meteorologisk institutt …';
  else if (fcState === 'fail') sum.textContent = 'Fikk ikke hentet værvarsel – trykk her for å sette vind selv';
  else {
    const t = fc && fc.upd ? new Date(fc.upd) : null;
    sum.textContent = `Værdata fra Meteorologisk institutt / Yr${t ? ` · varsel ${pad(t.getHours())}:${pad(t.getMinutes())}` : ''}${fc && fc.fresh === false ? ' (lagret)' : ''} · Endre`;
  }
  $('manual').checked = st.manual;
  document.querySelectorAll('#wd .btn').forEach((b) => b.classList.toggle('on', +b.dataset.d === st.mwd));
  $('ws').value = st.mws; $('wv').textContent = `${num(st.mws)} m/s`;
}
function badges(sc, s) {
  const w = sc.w;
  return `<span class="${sc.su.k === 'Sol' ? 's1' : /Halv|Delvis/.test(sc.su.k) ? 's2' : ''}">${sc.su.k}</span>`
    + (s.lys ? `<span class="${/Mørkt|Skumring/.test(sc.su.k) ? 's1' : ''}">Lysløype</span>` : '')
    + `<span class="${sc.wi.eff > 7 ? 'w3' : ''}">Vind ${num(sc.wi.eff)} m/s</span>`
    + (sc.sn ? `<span class="${sc.sn.cm >= 20 ? 'snow' : ''}">Snø ${sc.sn.cm} cm</span>` + (sc.sn.fresh >= 1 ? `<span class="snow">+${num(sc.sn.fresh)} cm nysnø</span>` : '') + (sc.sn.coming >= 2 ? `<span>${num(sc.sn.coming)} cm på vei</span>` : '') + (s.ski ? '<span>Skiløyper</span>' : '') : '')
    + (sc.sea ? `<span class="${sc.sea.c >= 18 ? 's1' : 'cold'}">Vann ${num(sc.sea.c)}°</span>` : '')
    + (w ? `<span>${Math.round(w.temp)}°</span>` : '')
    + (w && w.pr > .1 ? `<span class="rain">${num(w.pr)} mm/t</span>` : '')
    + (s.auto ? '' : `<span>${sc.wk.m} min fra P</span>`)
    + (st.me ? `<span>${num(km(st.me[1], st.me[0], s.pla, s.plo), 1)} km unna</span>` : '')
    + (s.grill === 'egnet' ? '<span>Grill: egnet</span>' : s.grill === 'sjekk' ? '<span>Grill: sjekk skilt</span>' : '');
}
function card(s, sc, extra = '') {
  return `<button class="card" type="button" data-id="${s.id}"><div class="meta"><span>${esc(s.a)} · ${esc(s.t)}</span><b>${sc.t}</b></div><h3>${esc(s.n)}</h3><div class="bd">${badges(sc, s)}</div><div class="bar"><i style="width:${sc.t}%"></i></div>${extra}</button>`;
}
// Hvor mange steder har meldt nedbør, og når på dagen er det tørrest?
function rainMsg() {
  const fixed = SPOTS.filter((s) => !s.auto), wet = (s, h) => { const w = wx(s, h); return w ? (w.pr > .1 ? 1 : 0) : null; };
  const now = fixed.map((s) => wet(s, st.hour)).filter((v) => v !== null);
  if (now.length < 5) return '';
  const n = now.reduce((a, b) => a + b, 0), share = n / now.length;
  if (share < .5) return '';
  let best = null;
  for (let h = 7; h <= 22; h++) {
    const v = fixed.map((s) => wet(s, h)).filter((x) => x !== null);
    if (v.length < 5) continue;
    const f = v.reduce((a, b) => a + b, 0) / v.length;
    if (!best || f < best.f) best = { h, f };
  }
  const dry = fixed.filter((s) => wet(s, st.hour) === 0).map((s) => s.n).slice(0, 4);
  const when = best && best.f < share - .15 ? ` Tørrest blir det rundt kl. ${fmtH(best.h)} (nedbør ved ${Math.round(best.f * 100)} % av stedene).` : ' Det ser ikke ut til å bli særlig tørrere senere denne dagen.';
  return `<div class="msg warn">Meteorologisk institutt melder nedbør kl. ${fmtH(st.hour)} ved ${n} av ${now.length} steder.${when}${dry.length ? ` Oppholdsvær nå: ${dry.map(esc).join(', ')}.` : ''}</div>`;
}
function drawList(di) {
  const m = st.mode, out = $('out'), vc0 = viewC(), c = sunPos(mk(st.hour), vc0.la, vc0.lo);
  let msg = '';
  if (c.alt <= 0) msg = `Sola er nede kl. ${fmtH(st.hour)}.${di.rise !== null ? ` Den står opp ${fmtH(di.rise)} og går ned ${fmtH(di.set)}.` : ''} Lune og lettgåtte steder kommer øverst.`;
  else if (di.max.alt < 15) msg = `Lav vintersol (maks ${Math.round(di.max.alt)}°): heier og åser kaster lange skygger – se de mørke feltene i kartet. Åpne svaberg og strender mot sør får mest sol.`;
  const aqx = airAt(AQ, mk(st.hour));
  const airMsg = aqx && aqx.lvl >= 2 ? `<div class="msg warn">Luftkvalitet i Kristiansand sentrum kl. ${fmtH(st.hour)}: <b>${aqx.label.toLowerCase()} forurensning</b> (varsel fra Meteorologisk institutt). Turer utenfor byene, i skog, på heia eller ved sjøen er bedre nå – særlig for barn og deg med astma.</div>` : '';
  const fail = airMsg + (fcState === 'fail' && !st.manual ? '<div class="msg warn">Fikk ikke kontakt med Meteorologisk institutt. Vind er satt manuelt – åpne «Værdata» over for å justere.</div>' : '');
  if (m === 'meet') {
    const mm = st.act === 'tur' ? 'best' : st.act;
    const res = SPOTS.map((s) => ({ s, w: bestWin(s, mm), wk: walk(s) })).filter((r) => r.w && r.wk.m <= st.maxWalk).sort((a, b) => b.w.v - a.w.v).slice(0, 4);
    out.innerHTML = `${fail}<div class="meet"><div class="seg" id="acts">${['tur', 'grill', 'bad'].map((a) => `<button type="button" data-act="${a}" class="${st.act === a ? 'on' : ''}">${a === 'tur' ? 'Tur' : a === 'grill' ? 'Grill' : 'Sol og bad'}</button>`).join('')}</div>
      <div class="timerow"><label for="mx">Maks gange fra P</label><output id="mxv">${st.maxWalk} min</output><input type="range" id="mx" min="3" max="40" step="1" value="${st.maxWalk}"></div>
      <p class="note" style="margin:0">Beste to-timersvindu mellom 07 og 23 for valgt dag, med sol, terrengskygge og værvarsel.</p></div>
      <div class="list">${res.length ? res.map((r) => { const sc = score(r.s, r.w.h + 1, mm); return card(r.s, sc, `<p class="when"><b>Møt kl. ${fmtH(r.w.h)}–${fmtH(r.w.h + 2)}</b> ${r.s.auto ? 'ved ' + esc(r.s.n) + ' (eget sted)' : `på ${esc(r.s.p)}, ${r.wk.m} min gange (${num(r.wk.k)} km)`}.</p>`); }).join('') : '<p>Ingen steder innenfor valgt gangtid. Øk maks gange.</p>'}</div>`;
    return;
  }
  if (m === 'ut') { out.innerHTML = fail + rainMsg() + drawUT(); return; }
  if (m === 'ski') { out.innerHTML = fail + drawSki(); return; }
  let res = SPOTS.map((s) => ({ s, sc: score(s, st.hour, m === 'all' ? 'best' : m) })).filter((r) => r.sc);
  if (m === 'bad' && st.badSort === 'temp') res = res.filter((r) => r.sc.sea).sort((a, b) => b.sc.sea.c - a.sc.sea.c);
  if (m === 'all') res.sort((a, b) => st.me ? km(st.me[1], st.me[0], a.s.pla, a.s.plo) - km(st.me[1], st.me[0], b.s.pla, b.s.plo) : a.s.n.localeCompare(b.s.n, 'nb'));
  else if (!(m === 'bad' && st.badSort === 'temp')) res.sort((a, b) => b.sc.t - a.sc.t);
  out.innerHTML = fail + rainMsg() + (msg ? `<div class="msg">${msg}</div>` : '')
    + (m === 'bad' ? badHead() : '')
    + (m === 'grill' ? '<div class="msg">Lite vind er best for grilling; over 8 m/s frarådes det. Husk bålforbudet i og nær skog 15. april–15. september.</div>' : '')
    + `<div class="list">${res.map((r) => card(r.s, r.sc)).join('')}</div>`;
}


function badHead() {
  const n = Object.keys(SEA).length;
  const warm = SPOTS.filter((s) => SEA[s.id]).map((s) => ({ s, v: seaOf(s, st.hour) })).filter((x) => x.v).sort((a, b) => b.v.c - a.v.c);
  return `<div class="seg" id="badSort"><button type="button" data-bs="best" class="${st.badSort !== 'temp' ? 'on' : ''}">Best samlet</button><button type="button" data-bs="temp" class="${st.badSort === 'temp' ? 'on' : ''}">Varmest vann</button></div>
    <div class="msg">${n ? `Sjøtemperatur (modell, Open-Meteo) for ${n} badeplasser ved sjøen${warm.length ? ` – varmest nå: <b>${esc(warm[0].s.n)} ${num(warm[0].v.c)}°</b>` : ''}. ` : extraState === 'loading' ? 'Henter sjøtemperatur … ' : 'Fikk ikke hentet sjøtemperatur nå. '}Innsjøer har ingen måling i appen. Målte temperaturer fra kommunene finner du på <a href="https://www.yr.no/nb/badetemperaturer" target="_blank" rel="noopener">yr.no/badetemperaturer</a>.</div>`;
}
function drawSki() {
  if (extraState !== 'ok' && !Object.keys(SNOW).length) return `<div class="msg">${extraState === 'fail' ? 'Fikk ikke hentet snødata akkurat nå. Prøv igjen litt senere.' : 'Henter snødybde og nysnø …'}</div>`;
  const res = SPOTS.map((s) => ({ s, sc: skiScore(s, st.hour) })).filter((r) => r.sc).sort((a, b) => b.sc.t - a.sc.t || b.sc.sn.cm - a.sc.sn.cm);
  const good = res.filter((r) => r.sc.sn.cm >= 15);
  const fresh = res.filter((r) => r.sc.sn.fresh >= 3).map((r) => r.s.n);
  const lead = good.length
    ? `Skiføre med minst 15 cm snø ved ${good.length} av ${res.length} steder${fresh.length ? `, nysnø siste døgn ved ${fresh.slice(0, 3).map(esc).join(', ')}` : ''}. Best nå: <b>${esc(good[0].s.n)}</b> (${good[0].sc.sn.cm} cm).`
    : `Lite eller ingen snø ved stedene i appen kl. ${fmtH(st.hour)} ifølge modellen. Prøv en annen dag eller sjekk heiene.`;
  return `<div class="msg">${lead}</div>
    <p class="note">Snødybden er modellert (Open-Meteo/DWD ICON, ca. 7 km rutenett), ikke målt i løypa – den kan bomme i bratt terreng og ved kysten. Preparering ser du på <a href="https://skisporet.no" target="_blank" rel="noopener">skisporet.no</a>.</p>
    <div class="list">${res.map((r) => card(r.s, r.sc)).join('')}</div>`;
}

/* ---------- turforslag fra UT.no ---------- */
const REG = { Flekkefjord: 'Lister og Sirdal', Farsund: 'Lister og Sirdal', Lyngdal: 'Lister og Sirdal', Kvinesdal: 'Lister og Sirdal', Hægebostad: 'Lister og Sirdal', Sirdal: 'Lister og Sirdal', Åseral: 'Setesdal og heiene', Tvedestrand: 'Østre Agder', Risør: 'Østre Agder', Åmli: 'Østre Agder', Gjerstad: 'Østre Agder', Vegårshei: 'Østre Agder', Froland: 'Østre Agder', Lindesnes: 'Lindesnes og Mandal', Mandal: 'Lindesnes og Mandal', Grimstad: 'Lillesand og Grimstad', Lillesand: 'Lillesand og Grimstad', Arendal: 'Arendal', Bykle: 'Setesdal og heiene', 'Evje og Hornnes': 'Setesdal og heiene', Bygland: 'Setesdal og heiene', Valle: 'Setesdal og heiene', Kviteseid: 'Vrådal (Telemark)', Iveland: 'Setesdal og heiene', Vennesla: 'Kristiansand' };
const utReg = (t) => REG[t.area] || 'Kristiansand';
const MON = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
// true/false om turen er i sesong for valgt dato; null hvis ukjent
function inSeason(t) {
  if (!t.season) return null;
  const sz = t.season.toLowerCase(), m = mk(st.hour).getMonth();
  if (sz.includes('hele')) return true;
  if (sz.includes('vinter')) return m === 11 || m <= 3;
  const ms = [...sz.matchAll(/[a-zæøå]{3}/g)].map((x) => MON.indexOf(x[0])).filter((i) => i >= 0);
  if (ms.length < 2) return null;
  const [a, b] = ms;
  return a <= b ? m >= a && m <= b : m >= a || m <= b;
}
function tourFacts(t) {
  return [t.level, t.km != null ? `${num(t.km)} km` : null, t.time, t.kind, t.hm != null ? `${t.hm} høydemeter` : null, t.season ? `Sesong: ${t.season}` : null].filter(Boolean);
}
function tourCard(t) {
  const s = t.spot && SPOTS.find((x) => x.id === t.spot), sc = s ? score(s, st.hour, 'best') : null;
  return `<div class="card ut"><div class="meta"><span>${esc(t.area)}${s ? ' · ' + esc(s.n) : ''}</span>${sc ? `<b>${sc.t}</b>` : ''}</div>
    <h3>${esc(t.title)}</h3>${inSeason(t) === false ? '<p class="off">Utenfor sesong nå – sjekk snø og forhold hos kilden.</p>' : ''}<p class="facts">${tourFacts(t).map(esc).join(' · ')}</p><p class="tip">${esc(t.tip)}</p>
    ${sc ? `<div class="bd">${badges(sc, s)}</div><div class="bar"><i style="width:${sc.t}%"></i></div>` : '<p class="note">Ikke koblet til et sted i kartet ennå. Trykk i kartet der turen går for å se sol og vind.</p>'}
    <div class="row" style="margin-top:10px"><a class="btn primary linkbtn" href="${esc(t.url)}" target="_blank" rel="noopener">Les hos ${esc(t.src || 'UT.no')}</a>${s ? `<button class="btn" type="button" data-open="${s.id}">Sol og vind her</button>` : t.find ? `<button class="btn" type="button" data-find="${esc(t.find)}">Finn i kartet</button>` : ''}</div></div>`;
}
function drawUT() {
  const areas = ['Alle', 'Lysløyper', ...new Set(UT_TOURS.filter((t) => t.kind !== 'Lysløype').map(utReg))];
  const chips = `<div class="seg chips" id="utAreas">${areas.map((a) => `<button type="button" data-uta="${esc(a)}" class="${a === st.utArea ? 'on' : ''}">${esc(a)}</button>`).join('')}</div>`;
  if (st.utArea === 'Lysløyper') { initLys(); return chips + drawLysList(); }
  let list = UT_TOURS.filter((t) => st.utArea === 'Alle' || utReg(t) === st.utArea);
  const sv = (t) => { const s = t.spot && SPOTS.find((x) => x.id === t.spot); return (s ? score(s, st.hour, 'best').t : -1) - (inSeason(t) === false ? 200 : 0); };
  list = list.map((t) => ({ t, v: sv(t) })).sort((a, b) => b.v - a.v).map((x) => x.t);
  const more = MORE_TIPS.map((m) => `<div class="more"><h3><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.src)}</a></h3><p class="note">${esc(m.note)}</p>
    ${m.names ? `<div class="seg chips">${m.names.map((n) => `<button type="button" data-find="${esc(n.split(' – ')[0])}">${esc(n)}</button>`).join('')}</div><p class="note">Trykk et navn for å finne det i kartet og se sol og vind.</p>` : ''}
    ${m.links ? `<ul>${m.links.map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a></li>`).join('')}</ul>` : ''}</div>`).join('');
  return `<div class="msg">Turforslag fra <a href="https://ut.no/" target="_blank" rel="noopener">UT.no</a> (DNT) og andre kilder, sortert etter forholdene akkurat nå. Les alltid hele beskrivelsen hos kilden før du går.</div>
    ${chips}
    <div class="list">${list.map(tourCard).join('')}</div><h2 class="moreh">Flere turtips</h2>${more}`;
}

/* ---------- lysløyper (OpenStreetMap) ---------- */
let LYS = null, lysState = 'idle';
function initLys() {
  if (lysState !== 'idle') return;
  lysState = 'loading';
  loadLys().then((fc) => {
    if (map && map.getSource('lys')) map.getSource('lys').setData(fc);
    setTimeout(() => { LYS = groupLys(fc); lysState = 'ok'; if (st.mode === 'ut') renderSoon(); }, 50);
  }).catch(() => { lysState = 'fail'; if (st.mode === 'ut') renderSoon(); });
}
function lysWx(g) {
  // været fra nærmeste faste sted (samme MET-varsel-rute i praksis innen noen km)
  let best = null;
  for (const s of SPOTS) { if (s.auto) continue; const d = kmBetween(g.la, g.lo, s.la, s.lo); if (!best || d < best.d) best = { s, d }; }
  return best && best.d < 25 ? wx(best.s, st.hour) : null;
}
function drawLysList() {
  const known = UT_TOURS.filter((t) => t.kind === 'Lysløype');
  const vc = viewC();
  let osm = '';
  if (lysState === 'loading' || lysState === 'idle') osm = '<p class="note">Henter lysløyper fra OpenStreetMap …</p>';
  else if (lysState === 'fail') osm = '<p class="note">Fikk ikke hentet lysløyper fra OpenStreetMap akkurat nå. Prøv igjen senere.</p>';
  else {
    const list = LYS.map((g) => ({ g, d: kmBetween(vc.la, vc.lo, g.la, g.lo) })).sort((a, b) => a.d - b.d).slice(0, 30);
    osm = `<p class="note">${LYS.length} opplyste løyper i Agder er registrert i OpenStreetMap. Her er de nærmeste midten av kartet:</p><div class="list">${list.map(({ g, d }) => {
      const w = lysWx(g);
      const facts = [`${num(g.km)} km`, `${num(d)} km unna`].concat(w ? [`${Math.round(w.temp)}°`, `vind ${num(w.ws)} m/s`, w.pr > .1 ? `${num(w.pr)} mm/t` : 'oppholdsvær'] : []);
      return `<div class="card ut lysc"><h3>${esc(g.name)}</h3><p class="facts">${facts.map(esc).join(' · ')}</p>
        <div class="row" style="margin-top:8px"><button class="btn primary" type="button" data-lys="${g.i}">Vis i kartet</button><button class="btn" type="button" data-lysp="${g.i}">Sol og vind her</button></div></div>`;
    }).join('')}</div>`;
  }
  return `<div class="msg">Lysløyper vises som gule, glødende linjer i kartet (knappen «Lys»). Trykk på en løype for vær og vind akkurat der. Tider for når lyset er på varierer – sjekk hos kommunen eller idrettslaget.</div>
    ${known.length ? `<h2 class="moreh">Kjente lysløyper</h2><div class="list">${known.map(tourCard).join('')}</div>` : ''}
    <h2 class="moreh">Alle lysløyper i kartdataene</h2>${osm}`;
}
function showLys(i, open) {
  const g = LYS && LYS.find((x) => x.i === +i); if (!g) return;
  closeSheets();
  if (!st.lys) { st.lys = true; setLysVis(); }
  if (map) map.fitBounds([[g.b[0], g.b[1]], [g.b[2], g.b[3]]], { padding: 60, maxZoom: 15, duration: 1200 });
  if (open) openPoint(g.lo, g.la, g.name);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function setLysVis() { if (mapReady) ['lys', 'lys-glow'].forEach((l) => map.setLayoutProperty(l, 'visibility', st.lys ? 'visible' : 'none')); $('tLys').setAttribute('aria-pressed', st.lys); save(); }

/* ---------- punkt i kartet ---------- */
let pin = null, ptSeq = 0;
function autoRows(s) {
  const h = heightAt(s.lo, s.la);
  return `<dt>Sted</dt><dd>${esc(s.place || 'Punkt i kartet')}${s.a ? ' · ' + esc(s.a) : ''}<br><span class="note">${s.la.toFixed(5)}, ${s.lo.toFixed(5)}</span></dd>
    ${h != null ? `<dt>Høyde</dt><dd>ca. ${Math.round(h)} moh.</dd>` : ''}
    <dt>Merk</dt><dd class="note">Sol og le regnes ut fra terrenget. Skog og bygninger rundt punktet er ikke med, og parkering er ukjent.</dd>`;
}
function nearbyHtml(s) {
  const near = SPOTS.filter((x) => x.id !== s.id && !x.auto).map((x) => ({ x, d: km(s.la, s.lo, x.la, x.lo) })).filter((r) => r.d < 8).sort((a, b) => a.d - b.d).slice(0, 5);
  const ids = new Set(near.map((r) => r.x.id));
  const tours = UT_TOURS.filter((t) => t.spot && ids.has(t.spot)).slice(0, 5);
  const nl = LYS && nearestLys(LYS, s.la, s.lo);
  const lysHtml = nl && nl.d < 10 ? `<p style="margin:6px 0"><button class="btn" type="button" data-lys="${nl.g.i}">${esc(nl.g.name)}</button> <span class="note">nærmeste lysløype · ${nl.d < .1 ? 'du er på løypa' : num(nl.d) + ' km'}</span></p>` : '';
  if (!near.length) return lysHtml ? `<h3>I nærheten</h3>${lysHtml}` : '';
  return `<h3>I nærheten</h3>${lysHtml}${near.map((r) => { const sc = score(r.x, st.hour, 'best'); return `<p style="margin:6px 0"><button class="btn" type="button" data-open="${r.x.id}">${esc(r.x.n)}</button> <span class="note">${num(r.d)} km · ${sc.su.k.toLowerCase()} · ${sc.t}/100</span></p>`; }).join('')}
    ${tours.length ? `<p class="note" style="margin-top:8px">Turforslag her: ${tours.map((t) => `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.title)}</a>`).join(', ')}</p>` : ''}`;
}
async function openPoint(lng, lat, name) {
  const seq = ++ptSeq;
  for (const k in SH) if (k.startsWith('tmp:')) delete SH[k];
  delete AQS.tmp; delete FC.tmp;
  TMP = autoSpot({ id: 'tmp', n: name || 'Valgt punkt', t: 'Punkt i kartet', la: lat, lo: lng, place: name || '' });
  loadSnowOne({ la: lat, lo: lng }).then((d) => { if (d && TMP && TMP.la === lat) { SNOW.tmp = d; if (!$('sheet').hidden) openSheet('tmp'); } }).catch(() => {});
  { const nl = LYS && nearestLys(LYS, lat, lng); if ((nl && nl.d < .15) || (name && /lysløype|opplyst løype/i.test(name))) { TMP.lys = true; TMP.t = 'Lysløype'; } }
  if (map) {
    if (!pin) { const el = document.createElement('div'); el.className = 'pin'; pin = new maplibregl.Marker({ element: el, anchor: 'bottom' }); }
    pin.setLngLat([lng, lat]).addTo(map);
  }
  openSheet('tmp');
  const jobs = [
    ensure([lng - .14, lat - .08, lng + .14, lat + .08], 10),
    loadForecasts([{ id: 'tmp', la: lat, lo: lng }]).then((r) => { if (r.data.tmp) FC.tmp = r.data.tmp; }),
    loadAir(lat, lng).then((a) => { AQS.tmp = a; }).catch(() => {})
  ];
  if (!name) jobs.push(reversePlace(lat, lng).then((p) => { if (p && TMP && seq === ptSeq) { TMP.n = p.dist != null && p.dist > 120 ? `Ved ${p.name}` : p.name; TMP.place = `${p.name}${p.type ? ' (' + p.type.toLowerCase() + ')' : ''}`; TMP.a = p.kommune || ''; } }).catch(() => {}));
  await Promise.all(jobs);
  if (seq === ptSeq && !$('sheet').hidden && getSpot('tmp') === TMP) openSheet('tmp');
}
function saveTmp() {
  if (!TMP) return;
  const o = { id: 'my' + Date.now().toString(36), n: TMP.n, a: TMP.a, t: 'Mitt sted', la: TMP.la, lo: TMP.lo, place: TMP.place };
  MINE.push(o); saveMine();
  const sp = autoSpot(o); SPOTS.push(sp);
  if (FC.tmp) FC[sp.id] = FC.tmp; if (AQS.tmp) AQS[sp.id] = AQS.tmp;
  if (mapReady) addMarker(sp);
  if (pin) pin.remove();
  TMP = null; openSheet(sp.id); renderAll();
}
function delMine(id) {
  MINE = MINE.filter((m) => m.id !== id); saveMine();
  const i = SPOTS.findIndex((x) => x.id === id); if (i >= 0) SPOTS.splice(i, 1);
  if (markers[id]) { markers[id].remove(); delete markers[id]; }
  closeSheets(); renderAll();
}

/* ---------- stedssøk ---------- */
let qT = 0, hits = [];
function showHits(list, msg) {
  hits = list; const box = $('hits');
  box.innerHTML = msg ? `<p class="note">${esc(msg)}</p>` : list.map((h, i) => `<button type="button" data-hit="${i}"><b>${esc(h.name)}</b><small>${esc([h.type, h.kommune].filter(Boolean).join(' · '))}</small></button>`).join('');
  box.hidden = !msg && !list.length;
}
async function runSearch(q, go) {
  q = q.trim(); if (q.length < 2) { showHits([]); return; }
  if (go) {
    const k = q.toLowerCase();
    const to = /^(snø|sno|ski|skiføre|skiforhold|langrenn|skiløype|skiløyper|løyper|nysnø)$/.test(k) ? 'ski' : /^(bad|bade|badetemp|badetemperatur|vanntemp|vanntemperatur|sjøtemp|sjøtemperatur)$/.test(k) ? 'bad' : /^(lysløype|lysløyper)$/.test(k) ? 'lys' : null;
    if (to) {
      showHits([]);
      if (to === 'lys') { st.mode = 'ut'; st.utArea = 'Lysløyper'; } else st.mode = to;
      if (to === 'bad' && /temp/.test(k)) st.badSort = 'temp';
      renderAll(); $('tabs').scrollIntoView({ behavior: 'smooth' }); return;
    }
  }
  const lq = q.toLowerCase();
  const local = SPOTS.filter((s) => s.n.toLowerCase().includes(lq)).slice(0, 4).map((s) => ({ name: s.n, type: s.auto ? 'Mitt sted' : 'Turområde i appen', kommune: s.a, lat: s.la, lon: s.lo, id: s.id }));
  let remote = [];
  try { remote = await searchPlaces(q); } catch { if (!local.length) { showHits([], 'Fikk ikke kontakt med Kartverkets stedsnavn. Prøv igjen, eller trykk i kartet.'); return; } }
  const list = [...local, ...remote].slice(0, 8);
  if (go && list.length) { pickHit(list[0]); return; }
  showHits(list, list.length ? '' : `Fant ingen steder i Agder som heter «${q}».`);
}
function pickHit(h) {
  showHits([]); $('q').blur();
  if (map) map.flyTo({ center: [h.lon, h.lat], zoom: 14, pitch: st.is3d ? 60 : 0, duration: 1600 });
  if (h.id) openSheet(h.id); else openPoint(h.lon, h.lat, h.name).then(() => { if (TMP && h.name) { TMP.place = `${h.name}${h.type ? ' (' + h.type.toLowerCase() + ')' : ''}`; TMP.a = h.kommune || TMP.a; if (!$('sheet').hidden && getSpot('tmp') === TMP) openSheet('tmp'); } });
}
function findName(n) { $('q').value = n; window.scrollTo({ top: 0, behavior: 'smooth' }); runSearch(n, true); }

/* ---------- detaljark ---------- */
function openSheet(id) {
  const s = getSpot(id); if (!s) return;
  const sc = score(s, st.hour, 'best'), wk = walk(s), bw = bestWin(s, 'best');
  const hrs = []; for (let h = 6; h <= 22; h++) hrs.push({ h, su: sunAt(s, h + .5), wi: windAt(s, h + .5) });
  const [y, m, d] = st.date.split('-');
  const inv = s.auto ? `Tur til ${s.n} ${d}.${m}.? Vi møtes kl. ${bw ? fmtH(bw.h) : fmtH(st.hour)}. Kart: https://www.google.com/maps?q=${s.la.toFixed(5)},${s.lo.toFixed(5)}`
    : `Tur til ${s.n} ${d}.${m}.? Vi møtes kl. ${bw ? fmtH(bw.h) : fmtH(st.hour)} på ${s.p} – ca. ${wk.m} min å gå (${num(wk.k)} km).`;
  const w = sc.w;
  $('sheetPan').innerHTML = `<div class="row between"><span class="note">${esc(s.a)} · ${esc(s.t)}</span><button class="btn" type="button" data-close>Lukk</button></div>
    <h2 id="shT">${esc(s.n)}</h2><div class="bd">${badges(sc, s)}</div><p>${esc(s.tip)}</p>
    <dl>${s.auto ? autoRows(s) : `<dt>Parkering</dt><dd>${esc(s.p)}</dd>
    <dt>Gange</dt><dd>ca. ${num(wk.k)} km, ${wk.m} min · ${esc(s.ter)}</dd>
    <dt>Tilgjengelig</dt><dd>${s.uu ? 'Lettgått, egnet for vogn' : 'Ikke tilrettelagt for rullestol/vogn'}</dd>`}
    <dt>Sol nå</dt><dd>${sc.su.k}${sc.su.p.alt > 0 ? ` (sola ${Math.round(sc.su.p.alt)}° over horisonten i ${dirName(sc.su.p.az)})` : ''}</dd>
    <dt>Vind her</dt><dd>${num(sc.wi.eff)} m/s – ${windWord(sc.wi.eff)}${s.auto ? (sc.wi.f >= 1 ? ', åpent mot vinden' : sc.wi.f > .5 ? ', delvis i le av terrenget' : ', i le av terrenget') : sc.wi.open ? ', åpent mot vinden' : ', i le'} (${num(sc.wi.ws)} m/s fra ${dirName(sc.wi.wd)}${sc.wi.src === 'met' ? ', MET' : ', satt manuelt'})</dd>
    ${w ? `<dt>Vær</dt><dd>${Math.round(w.temp)}° · ${esc(symText(w.sym) || '')} · skydekke ${Math.round(w.cloud)} %${w.pr > 0 ? ` · ${num(w.pr)} mm/t` : ''}</dd>` : ''}
    ${(() => { const n = snowAt(SNOW[s.id], mk(st.hour)); return n && (n.cm > 0 || n.fresh >= .5 || n.coming >= .5) ? `<dt>Snø</dt><dd>${n.cm} cm${n.fresh >= .5 ? ` · ${num(n.fresh)} cm nysnø siste døgn` : ''}${n.coming >= .5 ? ` · ${num(n.coming)} cm ventet neste døgn` : ''} <span class="note">(modell)</span></dd>` : ''; })()}
    ${(() => { const v = seaAt(SEA[s.id], mk(st.hour)); return v ? `<dt>Sjøtemperatur</dt><dd>${num(v.c)}° <span class="note">(modell, Open-Meteo)</span></dd>` : ''; })()}
    ${(() => { const a = airAt(AQS[s.id] || null, mk(st.hour)); return a ? `<dt>Luft</dt><dd><span class="aqdot" style="background:${a.color}"></span>${a.label} forurensning${a.pm25 != null ? ` · PM2,5 ${Math.round(a.pm25)} µg/m³` : ''}</dd>` : ''; })()}
    ${s.vern ? `<dt>Vern i nærheten</dt><dd>${s.vern.map((v) => `<a href="https://faktaark.naturbase.no/?id=${v.id}" target="_blank" rel="noopener">${esc(v.n)}</a> (${esc(v.f)})`).join(', ')}<br><span class="note">Egne regler kan gjelde, f.eks. for bål, ferdsel og hund. Se faktaarket.</span></dd>` : ''}
    ${s.auto ? '' : `<dt>Grill</dt><dd>${s.grill === 'egnet' ? 'Egnet for engangsgrill på stativ, på sand eller stein (sjekk skilt og bålforbud)' : s.grill === 'sjekk' ? 'Usikkert – sjekk skilting' : 'Ikke egnet'}</dd>`}
    <dt>Beste tid</dt><dd>${bw ? `${fmtH(bw.h)}–${fmtH(bw.h + 2)} (${bw.v}/100)` : '–'}</dd></dl>
    <h3>Time for time</h3>
    <div class="hours"><table><tr><th>Kl.</th>${hrs.map((x) => `<td>${pad(x.h)}</td>`).join('')}</tr>
    <tr><th>Sol</th>${hrs.map((x) => `<td><span class="c" title="${x.su.k}" style="background:${x.su.c}"></span></td>`).join('')}</tr>
    <tr><th>Vind</th>${hrs.map((x) => `<td style="${x.wi.eff > 7 ? 'color:#d2452b;font-weight:700' : ''}">${Math.round(x.wi.eff)}</td>`).join('')}</tr>
    <tr><th>Temp</th>${hrs.map((x) => `<td>${x.wi.w ? Math.round(x.wi.w.temp) + '°' : '–'}</td>`).join('')}</tr>
    <tr><th>Regn</th>${hrs.map((x) => `<td>${x.wi.w && x.wi.w.pr > .05 ? num(x.wi.w.pr) : ''}</td>`).join('')}</tr></table></div>
    <p class="note">Vind i m/s justert for le. Grå = skygge eller mørkt, gul = sol.</p>
    <div class="row" style="margin:12px 0"><a class="btn primary" style="display:inline-flex;align-items:center;text-decoration:none" href="https://www.google.com/maps/dir/?api=1&destination=${s.pla},${s.plo}" target="_blank" rel="noopener">${s.auto ? 'Veibeskrivelse hit' : 'Veibeskrivelse til P'}</a>
    <button class="btn" type="button" id="flyTo">Vis i kartet</button>
    ${s.id === 'tmp' ? '<button class="btn" type="button" id="saveMine">Lagre som mitt sted</button>' : s.auto ? '<button class="btn" type="button" id="delMine">Fjern fra mine steder</button>' : ''}</div>
    ${s.auto ? nearbyHtml(s) : ''}
    ${(() => { const ts = UT_TOURS.filter((t) => t.spot === s.id); return ts.length ? `<h3>Turforslag fra UT.no</h3>${ts.map((t) => `<p style="margin:6px 0"><a href="${esc(t.url)}" target="_blank" rel="noopener"><b>${esc(t.title)}</b></a><br><span class="note">${tourFacts(t).map(esc).join(' · ')}</span></p>`).join('')}` : ''; })()}
    <h3>Inviter turfølget</h3><textarea id="inv">${esc(inv)}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn" type="button" id="share">Del invitasjon</button><span class="note" id="shareMsg"></span></div>`;
  $('sheet').hidden = false; $('sheetPan').querySelector('[data-close]').focus();
  if (!AQS[s.id]) loadAir(s.la, s.lo).then((a) => { AQS[s.id] = a; if (!$('sheet').hidden && getSpot(id) === s) openSheet(id); }).catch(() => {});
  for (const k in markers) markers[k].getElement().classList.toggle('sel', k === id);
  $('flyTo').onclick = () => { closeSheets(); if (map) map.flyTo({ center: [s.lo, s.la], zoom: 14, pitch: st.is3d ? 62 : 0, duration: 1600 }); };
  if ($('saveMine')) $('saveMine').onclick = () => saveTmp();
  if ($('delMine')) $('delMine').onclick = () => delMine(s.id);
  $('share').onclick = async () => {
    const text = $('inv').value;
    try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); $('shareMsg').textContent = 'Kopiert'; }
    catch (e) { if (e && e.name === 'AbortError') return; $('inv').select(); $('shareMsg').textContent = 'Marker og kopier teksten'; }
  };
}
function closeSheets() { $('sheet').hidden = true; $('install').hidden = true; }

/* ---------- render ---------- */
function drawAll() { drawLight(); drawMarkers(); drawDial(); }
function renderAll() {
  $('hr').value = st.hour; $('hv').textContent = fmtH(st.hour);
  document.querySelectorAll('#tabs .tab').forEach((b) => { const on = b.dataset.m === st.mode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  document.querySelectorAll('#areas button').forEach((b) => b.classList.toggle('on', b.dataset.a === st.area));
  $('t3d').setAttribute('aria-pressed', st.is3d); $('t3d').textContent = st.is3d ? '3D' : '2D';
  $('tBase').textContent = 'Kart: ' + BASES[st.base];
  $('tBld').setAttribute('aria-pressed', st.bld);
  $('tTrail').setAttribute('aria-pressed', st.trails);
  $('tLys').setAttribute('aria-pressed', st.lys);
  drawDays(); const di = drawSunline(); drawWxNow(); drawList(di); drawAll(); save();
}
let rafPending = false;
function renderSoon() { if (rafPending) return; rafPending = true; requestAnimationFrame(() => { rafPending = false; renderAll(); }); }

/* ---------- værdata ---------- */
async function refreshWeather(force = false) {
  fcState = 'loading'; drawWxNow();
  const vc = viewC();
  const pts = [{ id: 'center', ...CENTER }, ...[...SPOTS].sort((a, b) => km(vc.la, vc.lo, a.la, a.lo) - km(vc.la, vc.lo, b.la, b.lo)).map((s) => ({ id: s.id, la: s.la, lo: s.lo }))];
  const r = await loadForecasts(pts, (o) => { FC = { ...FC, ...o }; renderSoon(); }, force);
  FC = { ...FC, ...r.data };
  fcState = r.ok === 0 ? 'fail' : r.fail ? 'partial' : 'ok';
  renderAll();
}

/* ---------- hendelser ---------- */
$('areas').innerHTML = Object.entries(AREAS).map(([k, a]) => `<button type="button" data-a="${k}">${a.label}</button>`).join('');
$('areas').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b || !map) return;
  st.area = b.dataset.a; const a = AREAS[st.area].b;
  const cam = map.cameraForBounds([[a[0], a[1]], [a[2], a[3]]], { padding: 30 });
  if (cam) map.flyTo({ ...cam, pitch: st.is3d ? 55 : 0, bearing: st.is3d ? -15 : 0, duration: 1500 });
  renderAll();
});
$('t3d').addEventListener('click', () => {
  st.is3d = !st.is3d;
  if (mapReady) {
    if (st.is3d) { map.setTerrain({ source: 'dem', exaggeration: 1.5 }); map.easeTo({ pitch: 55, duration: 800 }); }
    else { map.setTerrain(null); map.easeTo({ pitch: 0, bearing: 0, duration: 800 }); }
  }
  renderAll();
});
$('tLys').addEventListener('click', () => { st.lys = !st.lys; setLysVis(); if (st.lys) initLys(); });
$('tTrail').addEventListener('click', () => {
  st.trails = !st.trails;
  if (mapReady) map.setLayoutProperty('trails', 'visibility', st.trails ? 'visible' : 'none');
  if (st.trails && map && map.getZoom() < 12) map.flyTo({ zoom: 13, duration: 1200 });
  renderAll();
});
$('tBld').addEventListener('click', () => {
  st.bld = !st.bld;
  if (mapReady) map.setLayoutProperty('buildings', 'visibility', st.bld ? 'visible' : 'none');
  if (st.bld && map && map.getZoom() < 13.5) map.flyTo({ zoom: 15, pitch: 62, duration: 1400 });
  renderAll();
});
$('tBase').addEventListener('click', () => { const ks = Object.keys(BASES); setBase(ks[(ks.indexOf(st.base) + 1) % ks.length]); });
$('tSun').addEventListener('click', () => {
  if (!map) return; const vc = viewC(), p = sunPos(mk(st.hour), vc.la, vc.lo);
  if (!st.is3d) { st.is3d = true; map.setTerrain({ source: 'dem', exaggeration: 1.5 }); }
  map.easeTo({ bearing: p.az, pitch: 72, duration: 1400 }); renderAll();
});
$('tMe').addEventListener('click', () => {
  if (!navigator.geolocation) { $('tMe').textContent = 'Ikke støttet'; return; }
  $('tMe').textContent = 'Finner deg …';
  navigator.geolocation.getCurrentPosition((pos) => {
    st.me = [pos.coords.longitude, pos.coords.latitude]; $('tMe').textContent = 'Nær meg';
    if (map) {
      if (!meMarker) { const el = document.createElement('div'); el.className = 'me'; meMarker = new maplibregl.Marker({ element: el }); }
      meMarker.setLngLat(st.me).addTo(map); map.flyTo({ center: st.me, zoom: 11.5, duration: 1400 });
    }
    st.mode = 'all'; renderAll();
  }, () => { $('tMe').textContent = 'Fikk ikke posisjon'; setTimeout(() => ($('tMe').textContent = 'Nær meg'), 2500); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
});
$('days').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) { st.date = b.dataset.d; renderAll(); } });
$('hr').addEventListener('input', (e) => { st.hour = +e.target.value; $('hv').textContent = fmtH(st.hour); renderSoon(); });
$('now').addEventListener('click', () => { const n = new Date(); st.date = ds(n); st.hour = clampHour(n.getHours() + Math.round(n.getMinutes() / 15) / 4); renderAll(); });
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) { st.mode = b.dataset.m; renderAll(); } });
$('out').addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]'); if (a) { st.act = a.dataset.act; renderAll(); return; }
  const ua = e.target.closest('[data-uta]'); if (ua) { st.utArea = ua.dataset.uta; renderAll(); return; }
  const op = e.target.closest('[data-open]'); if (op) { openSheet(op.dataset.open); return; }
  const bs = e.target.closest('[data-bs]'); if (bs) { st.badSort = bs.dataset.bs; renderAll(); return; }
  const ly = e.target.closest('[data-lys]'); if (ly) { showLys(ly.dataset.lys, false); return; }
  const lp = e.target.closest('[data-lysp]'); if (lp) { showLys(lp.dataset.lysp, true); return; }
  if (e.target.closest('a')) return;
  const c = e.target.closest('.card[data-id]'); if (c) openSheet(c.dataset.id);
});
let mxT = 0;
$('out').addEventListener('input', (e) => {
  if (e.target.id !== 'mx') return;
  st.maxWalk = +e.target.value; $('mxv').textContent = `${st.maxWalk} min`;
  clearTimeout(mxT); mxT = setTimeout(() => { renderAll(); const m = $('mx'); if (m) m.focus(); }, 300);
});
$('wd').innerHTML = DIRS.map((t, i) => `<button class="btn" type="button" data-d="${i * 45}">${t}</button>`).join('');
$('wd').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) { st.mwd = +b.dataset.d; st.manual = true; renderAll(); } });
$('ws').addEventListener('input', (e) => { st.mws = +e.target.value; st.manual = true; renderSoon(); });
$('manual').addEventListener('change', (e) => { st.manual = e.target.checked; renderAll(); });
$('refresh').addEventListener('click', () => { st.manual = false; refreshWeather(true); });
$('wxNow').addEventListener('click', () => { $('wxsrc').open = true; $('wxsrc').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
document.addEventListener('click', (e) => { if (e.target.matches('.sheet') || e.target.closest('[data-close]')) closeSheets(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });

$('srch').addEventListener('submit', (e) => { e.preventDefault(); runSearch($('q').value, true); });
$('q').addEventListener('input', (e) => { clearTimeout(qT); const v = e.target.value; qT = setTimeout(() => runSearch(v, false), 300); });
$('hits').addEventListener('click', (e) => { const b = e.target.closest('[data-hit]'); if (b) pickHit(hits[+b.dataset.hit]); });
document.addEventListener('click', (e) => { const f = e.target.closest('[data-find]'); if (f) { closeSheets(); findName(f.dataset.find); } });
$('sheetPan').addEventListener('click', (e) => { const o = e.target.closest('[data-open]'); if (o) openSheet(o.dataset.open); const l = e.target.closest('[data-lys]'); if (l) showLys(l.dataset.lys, false); });

/* PWA */
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('installNative').hidden = false; });
$('installBtn').addEventListener('click', () => { $('install').hidden = false; });
$('installNative').addEventListener('click', async () => { if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; closeSheets(); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !st.manual) refreshWeather(false); });

/* start */
try {
  if (!localStorage.getItem('turvaer:hint')) {
    const t = document.createElement('div'); t.className = 'hint'; t.textContent = 'Tips: Trykk hvor som helst i kartet, eller søk etter et sted, for å se sol, le og vær akkurat der.';
    document.querySelector('.mapwrap').appendChild(t);
    const off = () => { t.remove(); try { localStorage.setItem('turvaer:hint', '1'); } catch { /* ok */ } };
    t.addEventListener('click', off); setTimeout(off, 9000);
  }
} catch { /* ok */ }
renderAll();
initWind();
initMap();
refreshWeather(false);
setTimeout(initDEM, 800);
loadAir(CENTER.la, CENTER.lo).then((a) => { AQ = a; renderAll(); }).catch(() => {});
setInterval(() => { if (!document.hidden && !st.manual) refreshWeather(false); }, 15 * 60 * 1000);
loadExtras().catch(() => {});
setInterval(() => { if (!document.hidden) loadExtras().catch(() => {}); }, 60 * 60 * 1000);
