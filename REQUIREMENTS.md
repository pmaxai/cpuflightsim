# CPU-only browser flight sim: requirements

Written for Claude, to be read at the start of every work session. It assumes no memory of earlier chats.

## 1. Goal

Grow `flight-sim.html` into a more realistic and better-looking flight sim, in small playable iterations, rendering on the CPU only.

## 2. User and target machine

- Debian 12, Google Chrome (or Chromium), AMD Ryzen 5800X (8 cores, 16 threads).
- Hardware acceleration is off and must stay off: turning it on breaks the system.
- GeoFS with software WebGL (SwiftShader) did not run well enough, even on low graphics.
- The user liked the first version of this sim.

## 3. Hard constraints

- **No WebGL and no WebGPU**, not even as an optional path. No instruction to enable GPU features.
- Runs in the browser. Free, no login, no server-side service, works offline.
- Never ask the user to run Chrome with special flags.
- Must start by opening a local HTML file. A build step is fine for development if the built output is committed and still opens that way.
- `file://` limits: no module workers or `fetch` of local files, and no `SharedArrayBuffer` (needs HTTP headers). If workers are used, create them from inline Blob URLs and transfer buffers.
- No third-party code or assets without a compatible licence, recorded in the repo.

## 4. Baseline (version 0; split into `src/` in iteration 1, built to `dist/flight-sim.html`)

A single HTML file, Canvas 2D, no dependencies.

- Rendering: flat-coloured polygons, near-plane clipping, painter's algorithm, width capped at 1280 px.
- World: ground, random fields, river, one runway, 50 city buildings, a tower, 24 pyramid mountains, 6 rings.
- Flight: throttle, pitch, bank, rudder, drag, simple stall, pitch self-levelling, ground roll, brake, landing and crash checks.
- UI: text instruments, messages, stall warning, restart.
- Controls: W/S throttle, Down/Up nose up/down, Left/Right bank, A/D rudder, Space brake, R restart.
- Known weaknesses: rings are not hidden by terrain; a ring vanishes when partly behind the camera; painter's sorting can misorder faces; collisions are approximate; ring check ignores direction.

## 5. Performance budget

- Target 60 fps, floor 30 fps, at 1280x720 on the target machine.
- Add an on-screen FPS and frame-time readout first, and ask the user for real numbers. Cloud test results do not count as their performance.
- Each iteration reports frame time before and after on the same test scene and machine.
- Offer quality settings (resolution, view distance) for anything costly.

Renderer test on the target machine (2026-12-26, 1280x618, 16 cores): 4 km view 6.0 ms and 9 km view 14.3 ms with 4 threads; 8 or 12 threads were slower at 9 km (24.4 ms). So the default is 4 threads, TypeScript without WebAssembly. The renderer is `src/raster.ts` with a worker per screen band (`src/renderer.ts`); terrain, level of detail and world are in `src/world.ts`.

Measured on the target machine (2026-12-26, iteration 1, user report): 1280x727, 60 FPS, 0.5 ms sim code time. The time covers the JavaScript calls, not necessarily all of Chrome's rasterising.

Iteration 2 (flight model) is done: `src/aircraft.ts` holds the Cessna 172S figures, and `test/flight.test.ts` checks them. Not modelled: gusts, ground effect, spins. Air density, thrust lapse and Mach effects were added later.

### Agreed order (2026-12-26)

1. Aerobatic plane (done).
2. Renderer prototype and measurement on the user's machine (`src/bench/`, plain TypeScript, Blob-URL workers). WebAssembly only if the numbers call for it.
3. Bigger low-poly world (hills, light and shadow, haze, trees) on the new renderer, using a heightmap that real elevation data can replace later.
4. (Done) Jet fighter and a small Boeing-style airliner (needs a longer runway). The user also accepts a blocky look if easier; low-poly was chosen.

The full cockpit instrument set comes after these: it is the next open item. Fly-by-wire for the jets and all aircraft figures are in `src/aircraft.ts`; they are approximations, not handbook data, except for the trainer.

Handling and models (2026-12-26): assist (flight-path hold) is on by default for the propeller planes and can be switched off for realistic flying; turns are auto-coordinated; the chase camera is smoothed and can orbit. Aircraft models are built in code in `src/plane.ts`; gear retraction is visual only.

Airports and navigation (2026-12-26): three fictional airports in `src/airports.ts` on a 154 km map, moving map, destination, ILS-style needles and a hold/NAV autopilot. The user chose fictional first; real places later.

Real places (2026-12-26): the default world is now Vienna and the eastern Alps (`src/vienna.ts`, `data/vienna.bin`, built by `tools/make_terrain.py`; heights from Sonny's LiDAR DTM, CC BY 4.0, rivers, lakes and towns from Natural Earth). Airports LOAV, LOWW, LOGM. The fictional world stays (key 0). Credit must stay visible in the game and the README.

Menu (2026-12-26): the user will extend this to many places. Menu in `src/menu.ts` (keyboard first, Esc pauses), places listed in `src/places.ts`, each real one described by `places/<id>.json` plus `data/<id>.bin`. Every place adds about 3.5 MB to the single file; if that gets too big, decide with the user whether the Docker image should serve places separately.

Website and Austria (2026-12-26, supersedes the single-file delivery): the user runs the Docker image and will put it on a website, so the build is `dist/index.html` plus one hashed data file per place, fetched on demand; `dist/` is not committed. Roadmap: all of Austria region by region, later other countries. Done: Vienna, Styria/Carinthia. The Red Bull Ring must be very well done (`src/circuit.ts`, outline in `places/styria.json`). No logos or sponsor artwork on a public site; keep data credits visible. 

## 6. Iterations

Each one ends playable. Order can change with user feedback.

| # | Iteration | Done when |
|---|-----------|-----------|
| 1 | Foundations: split code (flight model, world, renderer, input, UI), FPS readout, headless tests, fixed-step physics | Plays like version 0; tests pass; the user has sent FPS figures |
| 2 | Flight model: lift, drag, thrust, weight, angle of attack, stall, trim, flaps, wind | Takeoff, cruise, stall recovery and landing are tested with stated reference values for one light aircraft |
| 3 | Cockpit: airspeed, attitude, altimeter, heading, vertical speed, engine gauges | Readable at 1280x720; values match the simulation |
| 4 | Renderer: per-pixel depth buffer, lighting, fog; evaluate Web Workers and WebAssembly (SIMD) with a prototype and measurements | No sorting errors; choice is backed by numbers; budget met |
| 5 | World: heightmap terrain, level of detail, water, trees, more airports | Terrain collision matches what is drawn; budget met |
| 6 | Atmosphere and sound: sky, clouds, time of day, engine and wind audio | Each can be switched off; budget met |
| 7 | Gameplay: missions, landing score, gamepad, settings saved locally | Works after a restart; still playable if storage is unavailable |

## 7. Working rules

- Start each session by reading this file, the README and recent git history. If the repo differs from this document, say so.
- Do one iteration at a time and agree its scope first.
- Make small commits on a branch, then merge to `main` once tests pass (see Decisions).
- Test with GPU and WebGL disabled, look at screenshots, and say what was not tested.
- After each iteration, give the user a short list of things to try and update this file.

## 8. Decisions (2026-12-26)

- Priority: flight realism, then looks and missions.
- One light aircraft first.
- Fictional terrain now; real places (from open elevation data) later. Keep world data behind an interface so it can be swapped. Real-world data must be bundled or served by the container, with its licence recorded.
- Stack: Claude's choice. TypeScript, bundled by esbuild into one HTML file.
- Delivery: a single HTML file, or a public Docker image with a `docker-compose.yml`. The user does not work in the repo and does not review pull requests, so Claude merges to `main` after tests pass.

## 9. Open question

- Keyboard only, or a gamepad or joystick too?

Seamless map (2026-12-26, user: yes, keep it efficient): one map in `data/austria/` (overview plus 19 km tiles, streamed around the aircraft). All shaping is done by `tools/bake.ts`, not in the browser. New regions extend this map (`places/austria.json` bounds); they are not separate places. `src/circuit.ts` moved to `tools/circuit.ts`.

Graphics (2026-12-27): relief lighting and calmer ground colours are on; key X adds per-pixel ground, clouds and water reflections (off by default, about 2.5x the render time, user wants to try it and be able to revert). Version before this: branch `before-realistic`.

Graphics round 2 (2026-12-27, user: "make it default and work more on the graphics, always with efficiency in mind"): realistic is on by default; towns have streets and blocks; fewer polygons for trees and houses. Credits are in the menu under Info and credits, not on the map (user request). Version before this round: branch `before-graphics-2`.
