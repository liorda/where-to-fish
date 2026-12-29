# Where to fish: project notes

A static web app (no build step, no framework) for GitHub Pages at https://liorda.github.io/where-to-fish/. It ranks 159 California surf, pier, lake and river spots by fishing conditions for 8 days, within a 1, 2 or 3 hour drive. It is meant to be installed on Android from Chrome ("Add to home screen") and run full screen.

## What the owner asked for
- Centered on wherever they are, by GPS, never on a fixed address. Do not put anyone's home or location in the code. The default town is San Francisco.
- Surf, piers, lakes and rivers, in 1, 2 and 3 hour drive bands.
- One screen: the page never scrolls, only the list, the day strip and the panels do. Dense and compact.
- Sorting, themes, icons, colors and effects. Data freshness always visible. Photos of the locations.
- Links open in Chrome's in-app tab, not with a warning. That is why external links use target="_blank".
- Direct, precise wording. Plain English, no filler.

## Files
- `index.html`: markup, CSS, themes (`data-skin`), all drawing code, install button, GPS, panels.
- `logic.js`: scoring and legal-season rules. Pure functions, also loads in Node. Every hour gets a score. Rain and tide movement are judged over the three hours around it. The day's score is 75% the best three daylight hours in a row and 25% the average of the rest. `D.step` is the hours per step (1 now); scoring still reads older saved data with 3.
- Fish icons: `Fish.kinds(text)` in `logic.js` sorts a spot's `fish` line into 15 kinds. `FISH` in `index.html` holds a silhouette for each. A new fish name in `spots.json` must match one of the kinds.
- Fish filter: `S.fish` holds the picked kinds (empty means all). `fits(s)` keeps a spot that lists any of them. It applies to the list, map and day strip. The score stays the water's score, not one per fish.
- Location: `locate()` in `index.html` asks for precise GPS and waits up to 8 seconds after the first reading for one good to 500 m. `place()` picks the nearest town, says so when the reading is only rough, and never lets a rough automatic reading move the user off a town that still fits.
- Map zoom: pinch, drag, wheel and double tap move only the map, never the page. `view` in `index.html` holds the moved map and is null when fitted to the spots in range; a new town or driving time clears it. While a finger moves, the drawing is shifted at once and redrawn about 7 times a second. "Show all" fits it again.
- `live.js`: collects forecasts in the browser. Every service it uses allows cross-site requests: api.weather.gov, marine-api.open-meteo.com, api.tidesandcurrents.noaa.gov, waterservices.usgs.gov, api.water.noaa.gov. In-range spots load first, then the rest. The list shows as soon as some nearby weather is in (5 s at most if any has arrived), then redraws as services answer. A spot still missing something its score depends on carries `wait` and gets no score, so a safety cap can never arrive late. The last result is kept in Cache Storage (`fish-live`) for offline use.
- `spots.json`: the catalog. `grid` is the Weather Service grid, `z` the alert zones, `tide` the NOAA station, `sh` the share of ocean swell that reaches the beach, `g` the USGS gauge, `lid` the river forecast point, `proxy` a neighbor whose forecast shape is borrowed, `flow` = [too low, good from, good to, too high] in cfs, `clr` hours to clear after high water, `season` and `until` the season rule, `low` the column in the state low-flow tables.
- `sv` in `spots.json` is the Street View point: [lat, lon, heading], on the nearest named road and facing the water. Google shows a black screen where it has no imagery, so 13 spots have no `sv` and no button. 24 points were opened and work; the rest are on named roads but were not opened.
- Piers (`t: "pier"`): scored on tide movement 45, wind 30, water clarity 15, rain 10. `bay` = inside San Francisco or San Pablo Bay (surfperch closed April to July, health advice shown). `chk` = on the state list but no recent proof it is open, shown as "unconfirmed" in the list and "Not confirmed open" in the panel. `lic` = upstream of the Carquinez Bridge, so carry a license. `sh` on a pier means ocean swell reaches it: wave caps then start at 3 ft. No current pier has it.
- Pier and lake sources: the state's Public Piers and Jetties list (ds3090) and Planting Location list (ds2897), within 60 miles of San Francisco, each checked on December 28, 2026. The state list does not say when a pier shuts, so check each one before adding it.
- `scripts/piers.json`: the state pier list as last reviewed, name to closed or not. `scripts/state.py` compares it twice a day and the Data freshness panel shows what changed. After reviewing a change, update this file.
- `places.json`: towns, ZIP to town index, state outlines, and `drive`: per town, flat pairs of [spot index in `ids`, minutes]. Minutes are OSRM times x 0.92, up to 190. A new spot must be added to `spots.json`, to `ids` and to every town's `drive` list.
- `map/`: the land detail under the markers. `detail.json` has lakes, rivers, roads, built-up areas, peak and region names. `relief.webp` is shaded relief with see-through shade and light, so it works on every theme. `tools/build_map.py` rebuilds both. The app works without them.
- `state.json`: low-flow closures, trout plants and changes to the state pier list. A plant pattern in `scripts/state.py` can end in @county, because Vallejo and Castro Valley both have a Lake Chabot. Those two state pages block cross-site reads, so `scripts/state.py` collects them.
- `.github/workflows/deploy.yml`: deploys on every push to main. Twice a day it also runs `scripts/state.py`, commits `state.json` and deploys. It deploys Pages itself on purpose: commits made with the Actions token do not trigger a Pages build.
- `sw.js`: offline support, network first for code and data. Raise `V` if the shell file list changes.
- `tools/check_app.py`: phone-size browser check. `tools/add_photos.py`: adds queued photos from `tools/photo_queue.json` (empty now).

## Facts to respect
- Scores rate conditions, not the odds of a catch. Flow ranges, `sh`, and weights are estimates and the app says so.
- Safety caps must stay: dangerous surf, flood-level flow and severe alerts force a low score.
- A closed water never gets a score. Season rules were checked on December 27, 2026 against the 2026 state freshwater booklet.
- Google's photos may not be copied into the app. Photos are openly licensed or public domain, from Wikimedia Commons, Flickr, USGS and the Library of Congress. Keep author, license and link on each.
- Wikimedia limits downloads. Honor its wait times, do not look for a way around them.

## Tested, and not tested
- Tested in phone-size Chromium: live refresh (about 14 s), GPS, back button, offline, 0 page scroll. Live scores matched the original collector on 954 of 960 daily scores, the rest within 3 points. After the move from 3-hour to hourly steps, 897 of 918 daily scores stayed within 5 points.
- `scripts/state.py` reached both state pages from GitHub's servers on December 27, 2026. If they ever refuse it, the script keeps the last good copy.
- Not tested: a real Android phone and the install button.

## Open work
1. Photos: 117 of 159 spots have one, each looked at. None found for amador, modesto-res, tuolumne. The 39 spots added December 28, 2026 have no photo and no `sv` yet. Openverse (searches open Flickr photos) limits daily use: honor its wait time. Flickr's own search is closed to automated tools.
2. Dated text: `index.html` says crab traps are not allowed until January 2, 2027, 8:01 am, and that some sturgeon waters close January 1 to March 15. Update both, and "Rules checked", after those dates.
3. `logic.js` has fixed season dates (San Pablo Reservoir assumed closed until February 6). `until` dates in `spots.json` end in 2027. Check them each season.
4. Left out on purpose, look again later: Candlestick Point, McNears Beach, Doolittle Drive and Pier 45 (closed or damaged), Estuary Park and Sandy Wool Lake (construction), the Half Moon Bay and Bodega jetties (waves sweep the rocks), and Islais Creek, Saint Francis Jetty, Yerba Buena, Acqua Hotel, San Antonio, Webster Street, Arrowhead Marsh, Cuttings Wharf and Shollenberger (nothing found on access or catches).
5. The rest of the state's piers and planted waters are not added yet.
6. California only. Other states would need new spots, season rules and drive times.
