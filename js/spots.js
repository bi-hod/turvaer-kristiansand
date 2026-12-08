// Turområder i Kristiansand kommune (inkl. Søgne og Songdalen).
// Verneområder i nærheten (vern) er hentet fra Naturbase (Miljødirektoratet, NLOD). Bystranda og Høllen
// er rettet etter Yr sine badetemperatur-målepunkter.
// NB: Koordinater, parkering og vurderinger er omtrentlige anslag – kontroller og juster.
// Felter:
//  open: [fra, til] kompassgrader der sola slipper til (lokale hindringer som skog/bygg)
//  hor:  vegetasjons-/bygghorisont i grader (terrenget beregnes automatisk fra høydedata)
//  exp:  vindsektorer [fra, til] stedet ligger åpent mot (vind FRA disse retningene treffer)
//  ef / lee: vindfaktor når åpent / i le
//  grill: 'egnet' | 'sjekk' | 'nei'
export const SPOTS = [
  { id: 'odd', n: 'Odderøya – Bendiksbukta', a: 'Sentrum', t: 'Kyst og svaberg', la: 58.1335, lo: 7.9975, p: 'P Odderøya', pla: 58.1405, plo: 8.0005, open: [100, 290], hor: 2, exp: [[135, 315]], ef: 1, lee: .35, grill: 'egnet', bad: true, ter: 'Kupert sti', uu: false, tip: 'Svaberg mot sør og vest – sol fra formiddag til kveld om sommeren.' },
  { id: 'bys', n: 'Bystranda', a: 'Sentrum', t: 'Sandstrand', la: 58.1457, lo: 8.0077, p: 'Parkering i Kvadraturen', pla: 58.1478, plo: 8.0035, open: [90, 260], hor: 3, exp: [[90, 250]], ef: .9, lee: .4, grill: 'sjekk', bad: true, ter: 'Flatt', uu: true, tip: 'Kort vei fra byen – fint møtested, lite le ved sønnavind.' },
  { id: 'ban', vern: [{ n: 'Kristiansand kommuneskog', f: 'Dyrelivsfredning', id: 'VV00000390' }, { n: 'Gimlemoen', f: 'Naturminne', id: 'VV00002090' }], n: 'Baneheia – Stampene', a: 'Sentrum nord', t: 'Skog og vann', la: 58.1600, lo: 7.9930, p: 'P Baneheia/Ravnedalen', pla: 58.1625, plo: 7.9840, open: [140, 250], hor: 10, exp: [[180, 250]], ef: .45, lee: .25, grill: 'egnet', bad: true, ter: 'Kupert sti', uu: false, tip: 'Lune skogsvann – godt alternativ når det blåser på kysten.' },
  { id: 'rav', vern: [{ n: 'Kristiansand kommuneskog', f: 'Dyrelivsfredning', id: 'VV00000390' }], n: 'Ravnedalen', a: 'Sentrum nord', t: 'Park', la: 58.1650, lo: 7.9830, p: 'P Baneheia/Ravnedalen', pla: 58.1625, plo: 7.9840, open: [150, 220], hor: 14, exp: [[160, 220]], ef: .3, lee: .2, grill: 'nei', bad: false, ter: 'Flatt', uu: true, tip: 'Dalbunn: svært lunt, men skygge tidlig og sent.' },
  { id: 'jeg', n: 'Jegersberg', a: 'Gimlekollen', t: 'Skog og vann', la: 58.1735, lo: 8.0320, p: 'P Jegersberg', pla: 58.1690, plo: 8.0290, open: [120, 260], hor: 9, exp: [[160, 260]], ef: .45, lee: .25, grill: 'egnet', bad: true, ter: 'Grusvei og sti', uu: false, tip: 'Skogsvann med lune viker; best sol midt på dagen.' },
  { id: 'kuh', n: 'Kuholmen', a: 'Lund', t: 'Kyst', la: 58.1400, lo: 8.0260, p: 'P Kuholmen', pla: 58.1425, plo: 8.0255, open: [120, 280], hor: 2, exp: [[150, 290]], ef: .9, lee: .4, grill: 'egnet', bad: true, ter: 'Flatt', uu: true, tip: 'Lettgått kystperle like ved byen, fin for barnevogn.' },
  { id: 'ham', n: 'Hamresanden', a: 'Tveit', t: 'Sandstrand', la: 58.1830, lo: 8.0920, p: 'P Hamresanden', pla: 58.1850, plo: 8.0950, open: [150, 320], hor: 3, exp: [[150, 230], [320, 30]], ef: .8, lee: .35, grill: 'egnet', bad: true, ter: 'Flatt', uu: true, tip: 'Lang sandstrand mot vest – sol helt til solnedgang.' },
  { id: 'dve', vern: [{ n: 'Gåseholmen og Slettholmen', f: 'Naturreservat', id: 'VV00001680' }], n: 'Dvergsnestangen', a: 'Randesund', t: 'Kyst og svaberg', la: 58.1150, lo: 8.0800, p: 'P Dvergsnestangen', pla: 58.1200, plo: 8.0780, open: [90, 280], hor: 1, exp: [[90, 290]], ef: 1, lee: .45, grill: 'egnet', bad: true, ter: 'Kupert sti', uu: false, tip: 'Åpent mot havet: maks sol, men værhardt ved pålandsvind.' },
  { id: 'lin', vern: [{ n: 'Oksøy-Ryvingen', f: 'Landskapsvernområde', id: 'VV00002344' }], n: 'Flekkerøy – Lindebø', a: 'Flekkerøy', t: 'Kyst', la: 58.0640, lo: 7.9980, p: 'P Lindebø', pla: 58.0675, plo: 7.9960, open: [100, 290], hor: 2, exp: [[120, 300]], ef: 1, lee: .4, grill: 'egnet', bad: true, ter: 'Sti og svaberg', uu: false, tip: 'Skjærgårdsfølelse med sol hele dagen.' },
  { id: 'hel', n: 'Helleviga', a: 'Søgne', t: 'Kyst', la: 58.0330, lo: 7.7950, p: 'P Helleviga', pla: 58.0365, plo: 7.7960, open: [100, 280], hor: 2, exp: [[110, 290]], ef: 1, lee: .4, grill: 'egnet', bad: true, ter: 'Sti og svaberg', uu: false, tip: 'Stort friluftsområde ytterst i Søgne – åpne svaberg.' },
  { id: 'hol', n: 'Høllen', a: 'Søgne', t: 'Havn og kyst', la: 58.0787, lo: 7.8086, p: 'P Høllen', pla: 58.0805, plo: 7.8105, open: [110, 260], hor: 4, exp: [[120, 240]], ef: .7, lee: .35, grill: 'sjekk', bad: true, ter: 'Flatt', uu: true, tip: 'Koselig uthavn; lunere enn yttersida ved nordavind.' },
  { id: 'nod', n: 'Songdalselva ved Nodeland', a: 'Songdalen', t: 'Elv og skog', la: 58.1530, lo: 7.8170, p: 'P Nodeland sentrum', pla: 58.1500, plo: 7.8230, open: [130, 250], hor: 10, exp: [[180, 240]], ef: .4, lee: .2, grill: 'sjekk', bad: false, ter: 'Flatt', uu: true, tip: 'Lun elvetur i dalen – god når det blåser kraftig.' },
  { id: 'fin', n: 'Finsland – skog og vann', a: 'Songdalen', t: 'Skog og vann', la: 58.2950, lo: 7.6300, p: 'Parkering ved bygda', pla: 58.2990, plo: 7.6250, open: [120, 260], hor: 7, exp: [[200, 280]], ef: .5, lee: .25, grill: 'egnet', bad: true, ter: 'Sti', uu: false, tip: 'Innlandsheier: ofte varmere og stillere enn kysten om sommeren.' },
  { id: 'rin', n: 'Ringåsen og Ringknuten', a: 'Lund', t: 'Utsiktstopp', la: 58.1560, lo: 8.0480, p: 'P ved Vest-Agder-museet (Kongsgård)', pla: 58.1510, plo: 8.0440, open: [80, 260], hor: 6, exp: [[150, 250], [340, 30]], ef: .7, lee: .3, grill: 'nei', bad: false, ter: 'Sti', uu: false, tip: 'Lav topp med utsikt over Topdalsfjorden og byen (UT.no).' },
  { id: 'dkn', n: 'Dueknipen', a: 'Grim', t: 'Utsiktspunkt', la: 58.1510, lo: 7.9760, p: 'Parkering ved Grim', pla: 58.1490, plo: 7.9790, open: [90, 270], hor: 5, exp: [[150, 270]], ef: .7, lee: .3, grill: 'nei', bad: false, ter: 'Sti', uu: false, tip: 'Gammelt landemerke og utsiktspunkt – kort runde (UT.no).' },
  { id: 'oyl', vern: [{ n: 'Kjosbukta', f: 'Naturreservat', id: 'VV00001159' }, { n: 'Svingervann', f: 'Naturreservat', id: 'VV00002376' }], n: 'Øyliblikk dagsturhytte', a: 'Vågsbygd', t: 'Dagsturhytte', la: 58.1270, lo: 7.9480, p: 'P ved Øyliheia', pla: 58.1240, plo: 7.9450, open: [60, 220], hor: 3, exp: [[60, 250]], ef: .9, lee: .35, grill: 'sjekk', bad: false, ter: 'Sti, kupert', uu: false, tip: 'Åpen dagsturhytte med utsikt mot byfjorden – best ved soloppgang (UT.no).' },
  { id: 'hoy', vern: [{ n: 'Oksøy-Ryvingen', f: 'Landskapsvernområde', id: 'VV00002344' }], n: 'Flekkerøy – Høyfjellet friområde', a: 'Flekkerøy', t: 'Kyst og skog', la: 58.0720, lo: 7.9870, p: 'P Høyfjellet', pla: 58.0745, plo: 7.9900, open: [100, 290], hor: 4, exp: [[120, 300]], ef: .9, lee: .4, grill: 'egnet', bad: true, ter: 'Sti og svaberg', uu: false, tip: 'Startpunkt for flere UT.no-turer: Daumannsholmen, Brattåsen og Ansteins fyr.' },
  { id: 'tjo', vern: [{ n: 'Lunde', f: 'Naturreservat', id: 'VV00001437' }], n: 'Tjomsevannet', a: 'Søgne', t: 'Vann og kulturminner', la: 58.0960, lo: 7.7880, p: 'P Søgne gamle kirke', pla: 58.0905, plo: 7.7940, open: [120, 250], hor: 8, exp: [[180, 260]], ef: .5, lee: .25, grill: 'sjekk', bad: false, ter: 'Sti og vei', uu: false, tip: 'Rundtur med skanser fra gammel tid – gratis parkering ved kirken (UT.no).' },
  { id: 'otr', n: 'Otra elvepromenade', a: 'Lund', t: 'Elv', la: 58.1560, lo: 8.0050, p: 'P ved Lund', pla: 58.1520, plo: 8.0100, open: [100, 260], hor: 5, exp: [[160, 220], [340, 20]], ef: .6, lee: .3, grill: 'nei', bad: false, ter: 'Flatt', uu: true, tip: 'Flat og lettgått langs elva – vinden kanaliseres nord/sør.' }
];

// Utsnitt for hurtigknapper: [vest, sør, øst, nord]
export const AREAS = {
  alle: { label: 'Hele kommunen', b: [7.56, 58.0, 8.2, 58.32] },
  by: { label: 'Sentrum og øst', b: [7.93, 58.1, 8.12, 58.2] },
  vest: { label: 'Søgne og Songdalen', b: [7.58, 58.01, 7.9, 58.31] }
};

// Område for terrengskygger (høydedata lastes for dette utsnittet)
export const DEM_BBOX = [7.55, 57.99, 8.22, 58.33];
export const CENTER = { la: 58.146, lo: 7.995 };
