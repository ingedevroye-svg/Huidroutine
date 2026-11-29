# Mijn huidroutine – losse versie (PWA)

Losse versie van Inges Claude-app "Mijn huidroutine", voor iemand zonder Claude-account.
Alle gegevens blijven op het toestel van de gebruiker (localStorage + IndexedDB voor foto's).

- De hoofdmap is wat online gaat via GitHub Pages: index.html, manifest, service worker, iconen, promos.json.
- `tools/build.py` zet de bron van de Claude-artifact (`src.html`, ophalen met Artifact read) om naar `index.html`;
  `tools/standalone.js` bevat de lokale opslag, foto's, reservekopie, installeren en de promolijst.
- Bijwerken na een aanpassing aan Inges app: nieuwe `src.html` ophalen, `python3 tools/build.py src.html index.html`, testen, publiceren.

## promos.json
```json
{"updated":"ISO-tijd","items":[{"id":"uniek","shop":"Kruidvat","brand":"CeraVe","product":"Hydrating Cleanser","brandWide":false,
  "title":"2e aan halve prijs","promoPrice":9.99,"regularPrice":13.99,"validUntil":"2026-12-31","url":"https://..."}]}
```
De app toont een item als de winkel in de winkellijst van de gebruiker staat en het merk (en bij `brandWide:false` de productnaam) overeenkomt.
