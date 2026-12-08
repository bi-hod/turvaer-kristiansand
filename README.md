# Turvær Agder

Mobilapp (PWA) som viser hvor det er gode turforhold fra Lindesnes i vest til Arendal i øst og Hovden i nord. Den virker på iPhone og Samsung/Android.

- **3D-kart** med terreng (MapLibre GL, Kartverket topo og AWS Terrain Tiles)
- **Hus i 3D** fra OpenStreetMap (OpenFreeMap), med sollys fra riktig retning
- **Sol og skygge**: solbane, skyggekast fra terrenget for valgt tidspunkt og sol eller skygge time for time per sted
- **Vind**: værvarsel fra Meteorologisk institutt (samme data som Yr), justert for le per sted
- **Turforslag fra UT.no** (fakta og lenker, i `js/ut.js`)
- **Luftkvalitet** fra MET (`js/air.js`) og **verneområder** fra Naturbase
- **Trykk i kartet eller søk** (Kartverkets stedsnavn) for sol, le, vær og luft på et hvilket som helst punkt, og lagre egne steder
- **Gåavstand** fra parkering, **grillsteder**, **møteforslag** og **Nær meg**

## Rette eller legge til turområder
Alle steder ligger i `js/spots.js`. Koordinater, parkering og vurderinger er omtrentlige anslag og bør kontrolleres.

## Værdata
`js/weather.js` henter MET Locationforecast 2.0 direkte fra nettleseren, som sender Origin-header. Svarene mellomlagres til `Expires`, minst 30 minutter, i tråd med METs vilkår. Kreditering: Meteorologisk institutt / Yr, CC BY 4.0.

## Publisering
Statisk side uten byggesteg. GitHub Pages: Settings → Pages → Deploy from branch → `main` / `(root)`.
