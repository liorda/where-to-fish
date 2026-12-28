# Where to fish

A web app that ranks California surf beaches, public piers, lakes and rivers by fishing conditions within a 1, 2 or 3 hour drive.

- `index.html`, `logic.js`, `live.js`: the app. It collects forecasts in the browser from the National Weather Service, NOAA, USGS and Open-Meteo.
- `spots.json`: the spot catalog. Flow ranges and beach shelter values are estimates.
- `places.json`: towns, ZIP codes, state outlines and typical drive times (OpenStreetMap routing).
- `state.json`: low-flow closures and trout plants from the California Department of Fish and Wildlife. A scheduled workflow runs `scripts/state.py` twice a day.
- `map/`: lakes, rivers, roads and relief from the US Census Bureau, Natural Earth and Mapzen terrain tiles.
- `photos/`: from Wikimedia Commons, resized. Credits and licenses are in `photos/photos.json` and on each photo.

Scores rate conditions, not the odds of a catch. Check the current regulations before you fish.
