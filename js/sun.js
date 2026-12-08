// Solposisjon (etter SunCalc / Astronomical Algorithms). Asimut i kompassgrader (0 = nord).
const R = Math.PI / 180;
export function sunPos(date, lat, lon) {
  const d = date.valueOf() / 864e5 - 0.5 + 2440588 - 2451545;
  const M = R * (357.5291 + 0.98560028 * d);
  const C = R * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + R * 102.9372 + Math.PI;
  const e = R * 23.4397;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const H = R * (280.16 + 360.9856235 * d) + R * lon - ra;
  const p = R * lat;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(dec) * Math.cos(p));
  return { alt: alt / R, az: ((az / R) + 180 + 360) % 360 };
}

// Soloppgang, solnedgang og høyeste sol for en dag (lokal tid), 2-minutters oppløsning
export function dayInfo(y, m, d, lat, lon) {
  let rise = null, set = null, max = { alt: -90, h: 12, az: 180 };
  for (let i = 0; i <= 1440; i += 2) {
    const t = new Date(y, m - 1, d, 0, i);
    const p = sunPos(t, lat, lon);
    if (p.alt > -0.833) { if (rise === null) rise = i / 60; set = i / 60; }
    if (p.alt > max.alt) max = { ...p, h: i / 60 };
  }
  return { rise, set, max };
}
