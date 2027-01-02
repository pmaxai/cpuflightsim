# CPU-only browser flight sim: requirements

Written for Claude, to be read at the start of every work session. It assumes no memory of earlier chats.

## 1. Goal

A realistic-looking, playable flight sim that renders on the CPU only, grown in small playable iterations, to run on
the user's own machine and on their website.

## 2. User and target machine

- Debian 12, Google Chrome, AMD Ryzen 5800X (8 cores, 16 threads). Timezone Europe/Vienna.
- Hardware acceleration is off and must stay off: turning it on breaks the system.
- Keyboard only (German layout: Y and Z are swapped, `src/input.ts` handles it).
- Does not touch the repository, not even pull requests. Claude branches, commits, merges fast-forward to `main`
  and pushes.
- Gets the sim as a public Docker image (`docker-compose.yml`). Not interested in implementation details.

## 3. Hard constraints

- **No WebGL and no WebGPU**, not even as an optional path. No instruction to enable GPU features.
- Runs in the browser: free, no login, no server-side service (static files only).
- No third-party code, data or artwork without a compatible licence, recorded in the README and the Info screen.
- No logos, sponsor artwork or mascots on a public site.
- "Keep it efficient", "always with efficiency in mind" (user). Measure before and after anything in the render path.

## 4. Wishes (user, in their words)

- "I definitely need Zeltweg and the area around it. The red bull ring must be very well implemented as well."
- "Step by step all of austria should follow (later other countries)."
- "I am with the docker setup, this will also go to the website, so plan with it."
- "Lets try this, but make sure we can revert": keep revert points (branches; tag pushes are refused).
- Credits in a menu info section, not on the map.

## 5. Architecture

TypeScript (strict), bundled by esbuild (`build.mjs`) into `dist/index.html` plus data files with hashed names,
served by nginx. CI (`.github/workflows/publish.yml`) type-checks, tests, builds and pushes the image to ghcr.io.

| Area | Files |
|---|---|
| Drawing | `raster.ts` (software rasteriser, 1/z depth), `photo.ts` (per-pixel ground, sky, sun, clouds), `look.ts`, `weather.ts`, `renderer.ts` + `worker.ts` (one worker per band of the picture) |
| World | `world.ts`, `realworld.ts`, `stream.ts` (tiles around the aircraft), `codec.ts`, `airfield.ts`, `airports.ts`, `scenery.ts`, `cars.ts`, `traffic.ts`, `air.ts` (thermals, ridge lift), `roads.ts` (roads, railways, rivers, their traffic), `life.ts` (cable cars, balloons, boats), `explore.ts` |
| Flying | `flight.ts`, `aircraft.ts`, `heli.ts`, `autopilot.ts`, `nav.ts`, `landing.ts`, `missions.ts` |
| Interface | `main.ts`, `menu.ts`, `input.ts`, `ui.ts`, `navhud.ts`, `cockpit.ts`, `camera.ts`, `map.ts`, `labels.ts`, `sound.ts` |
| Models | `plane.ts`, `models.ts`, `newmodels.ts`, `helimodel.ts`, `shapes.ts` |
| Data tools | `tools/make_terrain.py`, `tools/bake.ts`, `tools/landmarks.ts`, `tools/circuit.ts`, `tools/roads.ts`, `tools/streams.ts` (smaller rivers from the heights); inputs in `places/` |

- One map, `data/austria/`: 75 m grid, 256-cell tiles plus an overview of every 8th point; detail within 14 km.
- All shaping of the ground (airfields, circuit, buildings) happens in `tools/bake.ts`, not in the browser. New regions
  extend this map; they are not separate places.
- Fixed faces are grouped in 400 m squares and skipped when out of sight or smaller than a pixel.
- A face may be `unlit`, `glow` (a lamp at night) or `near` (only drawn close by).
- Scripts for the workers and the list of data files are injected by `build.mjs`.

## 6. Performance

- Target 60 fps, floor 30 fps at 1280x720. The picture is drawn smaller and stretched if it cannot keep up.
- Cloud measurements are only for comparing before and after; they are not the user's performance.
- Measured by the user: about 14 ms per frame with the realistic look at 18 km view (2026-12-27, before the work of
  that night). 4 threads were fastest (8 and 12 were slower).
- 2026-12-28, with draw ahead: detailed terrain gets better with more threads, simple terrain is best with 4. So the
  menu keeps a number for each, up to 16; automatic is half the processor's threads (at most 8) and 4.

## 7. State (2026-12-27)

Done: flight model checked against Cessna 172S handbook figures (other aircraft are approximations); 10 aircraft
including a helicopter; all of Austria with 16 airfields; Red Bull Ring; landmarks; day/evening/night, weather,
seasons, wind with gusts; landing aids and marks; tasks; sound; cockpit, chase and flyby views, replay; thermals
and other traffic; names in the view; help page for first visitors.

Not verified: nobody has flown the features of the 2026-12-27 night session by hand yet; the sound has never been
listened to; no browser other than headless Chromium has been tried.

Known limits: airfield layouts are invented; main roads and railways are routed over the height grid (places/roads.json, tools/roads.ts), so
approximate; no small roads or streams; the smaller rivers are computed, not surveyed; the autopilot lands
(not at LOKL) but goes round or circles when it arrives too high, and in the narrow Inn valley it can fly
into a wall on the way to Innsbruck; the straight final into Innsbruck from the west and into Zell am See from the
reversed end run into mountains; rings and buildings have simple collision shapes.

## 8. Ideas for later

- Motorways and railways from surveyed data (they are routed by the game's own tool now).
- An autopilot that follows valleys on the way through the mountains.
- Gamepad or joystick (ask first).

## 9. Working rules

- Start by reading this file, the README and recent git history. If the repo differs from this document, say so.
- Small commits on a branch, merge to `main` when type check and tests pass.
- Test with GPU and WebGL disabled, look at screenshots, and say what was not tested.
- Give the user a short list of things to try, and update this file.

## 10. Revert points (branches on the remote)

`before-realistic`, `before-graphics-2`, `before-airports`, `before-all-austria`, `before-planes`, and
`first-version` (the state before the unattended session of 2026-12-27).

High altitude: the view grows with height up to 250 km, far land costing little; a round earth with a curved horizon
(menu: stronger than real, or true to life) and a sky that darkens upwards. Revert point: branch `before-high-altitude`.

## Version 2 (version 1 is the branch `version-1`)

The sim is for its owner; free flying stays the heart of it.
- 2.0 Aerobatics scoring over the Red Bull Ring with fighter or interceptor: figures recognised as they are flown, lower
  and cleaner pays more, repeats pay less. A crash loses the current run, the best score stays. Programmes optional.
- 2.1 A map base that works far from Austria (the flat projection and the all-at-once coarse map do not), then Italy
  as far as Grado.
- Later, one at a time: Rome, Berlin, Amsterdam, Barcelona, with their landmarks. One can start at any of them, and a
  time-lapse key shortens long cruises. Container size does not matter.

2.1 done as far as: Lambert projection (src/geo.ts), Italy down to Venice and Grado (Copernicus heights south of 46°,
branch `heights`), time-lapse key. The coarse overview is still loaded at once (2.4 MB for this map); load it in
pieces when a much larger area makes that slow. Revert point: branch `before-italy`.

2.2 done: Rome. The map reaches 41.5° north with both coasts; Colosseum, St Peter's and other sights, seven airfields,
a sightseeing mission. Towns OpenStreetMap has mapped no land use for are recognised by their buildings. Because of the
size of a repository, the built map lives on the branch `map` and the OpenStreetMap extracts on `osm-regions`, one
folder each. Revert point: branch `before-rome`. Also fixed: since the high-altitude change, buildings and the lines of
roads and rivers had not been drawn at all.

2.3 done: west to Barcelona, ahead of Berlin and Amsterdam. Map 41.1..49° north, 1.6..17.3° east (17920 x 12800
cells; heights west of 9° from Copernicus at 90 m), OpenStreetMap detail along the whole way. The overview loaded at
once is now 8.5 MB and about 130,000 fixed faces: split them up before the map grows much further (Berlin and
Amsterdam). Revert point: branch `before-barcelona`.

2.4 done: north to Berlin. Map 41.1..53° north, 1.6..17.3° east (17920 x 18688 cells), OpenStreetMap detail for
Czechia, Bavaria, Saxony, Saxony-Anhalt, Thuringia and Brandenburg added. Fixed shapes now come with their terrain tile
(`f_*.bin`) and the lines of the big map are loaded in the background (`lines.bin`), so that starting does not slow
down as the map grows. Revert point: branch `before-berlin`. Left on the list: Amsterdam (inside the map's bounds
already; it needs the OpenStreetMap extracts on the way there).
