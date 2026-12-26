# CPU Flight Sim

A small browser flight sim that renders on the CPU only: no WebGL, no WebGPU. A software renderer draws the landscape across several CPU threads.

You fly over **Vienna and the eastern Alps** (about 154 x 154 km, real terrain), or over a fictional world. Choose in the menu.

## Play

**Single file:** download [`dist/flight-sim.html`](dist/flight-sim.html) and open it in a browser.

**Docker:** download [`docker-compose.yml`](docker-compose.yml), then in its folder run `docker compose up -d` and open <http://localhost:8080>. Stop with `docker compose down`.

## Menu

The game starts in a menu: place, start and destination airport, aircraft and wind. Arrows choose, Enter confirms. **Esc** pauses a flight and opens it again. It remembers your last choice.

## Controls

| Key | Action |
|---|---|
| W / S | Throttle up / down |
| Down / Up | Nose up / down |
| Left / Right | Bank; keep holding to roll all the way round |
| A / D | Rudder |
| E / Q | Trim nose up / down (sets the speed it settles at) |
| F / V | Flaps down / up |
| N | Wind: calm, light, moderate |
| C | Camera: front, cockpit, chase |
| J / L, I / K, O | Chase view: look around the plane, up or down, reset |
| H | Flight assist for the two propeller planes (on by default) |
| Space | Brakes; on the jets also airbrake and spoilers, in the air and on the ground |
| R | Restart |
| 7 / 8 / 9 | Restart at the place's first, second or third airport |
| Esc | Pause and open the menu |
| P | Next destination |
| M | Map: corner, whole world, off |
| Z | Autopilot (in the air): off, hold, navigate |
| G | View distance: 12, 18, 7 km |
| T | Rendering threads (4 is the default) |
| 1 / 2 / 3 / 4 | Trainer, aerobatic, jet fighter, airliner (restarts on the runway) |
| B | Afterburner (jet fighter): about Mach 1.3 near the ground, over Mach 2 above 10 km |

## Navigating

The top left shows the destination's distance, bearing (compare with HDG) and time to go. Within 30 km on the approach side, two needles appear: fly towards the pink diamonds to get onto the runway line (bottom) and the glide path (right).

The autopilot holds height, heading and speed. While it is on, Up/Down, Left/Right and W/S change those targets (Down raises the height). In NAV mode it flies to a point 12 km out and lines up with the runway; you lower the height and land.

## Flying it

With assist on (and always in the jets), letting go of the arrows holds your flight path, so there is no trimming. Turns are coordinated for you; the rudder is optional. The airliner will not bank past 40 degrees.

- **Take off:** full throttle, hold Down briefly at the speed the message names, then let go. Raise flaps with V.
- **Land:** reduce throttle, add flaps, push gently to set the descent, and ease the nose up just above the runway. Touch down at less than 3 m/s sink. The shadow shows how high you are.
- **Unassisted (H):** trim the nose down with Q or up with E to set your speed. If STALL appears, let go of Down and add throttle.

The top right shows thread count, view distance, canvas size, frames per second and the time the sim's own code takes per frame.

## Real terrain

`data/vienna.bin` (75 m grid) is built by [`tools/make_terrain.py`](tools/make_terrain.py), which lists the inputs.

- Heights: Sonny's LiDAR Digital Terrain Models of Europe, <https://sonny.4lima.de>, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed here: resampled to 75 m, water and airport areas levelled.
- Rivers, lakes and built-up areas: [Natural Earth](https://www.naturalearthdata.com/), public domain.

Buildings, woods and fields are generated, apart from a few Vienna and Bratislava landmarks drawn as simple blocks. Smaller rivers and lakes and all roads are missing. Not for real navigation.

## Adding a place

1. Write `places/<id>.json` (see [`places/vienna.json`](places/vienna.json)): centre, airports, landmarks, town names, rings.
2. Run `tools/make_terrain.py` to make `data/<id>.bin`.
3. Add it to the list in [`src/places.ts`](src/places.ts).

Each place adds about 3.5 MB to the single file. The tool and the map size are set up for 154 x 154 km in Europe.

## Develop

    npm ci
    npm run typecheck && npm test && npm run build

`dist/flight-sim.html` is committed; CI fails if it does not match the source. Plans are in [`REQUIREMENTS.md`](REQUIREMENTS.md).
