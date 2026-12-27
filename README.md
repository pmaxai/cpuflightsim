# CPU Flight Sim

A small browser flight sim that renders on the CPU only: no WebGL, no WebGPU. A software renderer draws the landscape across several CPU threads.

You fly over **Vienna and the eastern Alps** (about 154 x 154 km, real terrain), or over a fictional world. Choose in the menu.

## Run

Download [`docker-compose.yml`](docker-compose.yml), then in its folder run `docker compose up -d` and open <http://localhost:8080>. Update with `docker compose pull && docker compose up -d`, stop with `docker compose down`.

**On a website:** the container is a plain static web server on port 80 (published on 127.0.0.1:8080 by the compose file). Put your reverse proxy with HTTPS in front of it. The page is small; the terrain (a 0.4 MB overview, then tiles of about 50 kB along the flight path) is downloaded as needed and cached by the browser. Keep the data credits visible.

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
| X | Realistic ground and clouds off / on (on by default; off needs about half the CPU) |
| J / L, I / K, O | Chase view: look around the plane, up or down, reset |
| H | Flight assist for the two propeller planes (on by default) |
| Space | Brakes; on the jets also airbrake and spoilers, in the air and on the ground |
| R | Restart |
| 7 / 8 / 9 | Restart at the first, second or third airport in the menu's list |
| Y | Sound off and on (volume: in the menu) |
| 0 | Landing hoops off and on |
| Esc | Pause and open the menu |
| P | Next destination |
| M | Map: corner, whole map, off |
| Z | Autopilot (in the air): off, hold, navigate |
| G | View distance: 12, 18, 7 km |
| T | Rendering threads (4 is the default) |
| 1 to 6, U | Trainer, aerobatic, jet fighter, airliner, motor glider, turboprop (restarts on the runway); U steps through all nine, including business jet, interceptor and transport |
| B | Afterburner (jet fighter): about Mach 1.3 near the ground, over Mach 2 above 10 km |

## Navigating

The top left shows the destination's distance, bearing (compare with HDG) and time to go. Within 30 km on the approach side, two needles appear: fly towards the pink diamonds to get onto the runway line (bottom) and the glide path (right).

The autopilot holds height, heading and speed. While it is on, Up/Down, Left/Right and W/S change those targets (Down raises the height). In NAV mode it flies to a point 12 km out and lines up with the runway; you lower the height and land.

## Flying it

With assist on (and always in the jets), letting go of the arrows holds your flight path, so there is no trimming. Turns are coordinated for you; the rudder is optional. The airliners and the transport will not bank past 40 degrees.

- **Take off:** full throttle, hold Down briefly at the speed the message names, then let go. Raise flaps with V.
- **Height:** ALT is above sea level, HEIGHT is above the ground under you and reads 0 on touchdown.
- **Landing lights:** the four lamps left of the runway show your glide path: two white and two red is right, more white is too high, more red is too low.
- **Land:** reduce throttle, add flaps, push gently to set the descent, and ease the nose up just above the runway. Touch down at less than 3 m/s sink. The shadow shows how high you are.
- **Unassisted (H):** trim the nose down with Q or up with E to set your speed. If STALL appears, let go of Down and add throttle.

The top right shows thread count, view distance, canvas size, frames per second and the time the sim's own code takes per frame.

## Real terrain


The airports have markings, taxiways, aprons with parked aircraft, buildings, a tower and a windsock, built by [`src/airfield.ts`](src/airfield.ts) from a `field` entry in the place file. The layouts are invented; only runway positions and headings follow the real fields.
The whole of Austria is one seamless map, with LOAV, LOWW, LOGM, LOXZ, LOWG, LOWK, LOWS, LOWI, LOWL, LOWZ, LOIH and the Red Bull Ring: take off anywhere and fly to any other airport without a break. The sim holds a coarse overview of the whole area and downloads detailed 19 km tiles only around the aircraft. The data (`data/austria/`, 75 m grid, about 26 MB in all) is made by [`tools/make_terrain.py`](tools/make_terrain.py) and [`tools/bake.ts`](tools/bake.ts).

- Heights: Sonny's LiDAR Digital Terrain Models of Europe, <https://sonny.4lima.de>, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed here: resampled to 75 m, water and airport areas levelled.
- Rivers, lakes and built-up areas: [Natural Earth](https://www.naturalearthdata.com/), public domain, with some towns and lakes added by hand.
- Circuit outline: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), Copyright (c) 2019-2025 Tomislav Bacinger, MIT licence. Width, kerbs, run-off, buildings and grandstands are approximations. The sim is not affiliated with the circuit or its owner; no logos are used.

Buildings, woods and fields are generated, apart from a few Vienna and Bratislava landmarks drawn as simple blocks. Smaller rivers and lakes and all roads are missing. Not for real navigation.

## Extending the map

1. Widen `bounds` in [`places/austria.json`](places/austria.json) if needed, and describe the new region in `places/<region>.json` (see [`places/styria.json`](places/styria.json), and add it where the other regions are listed): airports, landmarks, town names, rings.
2. Add the region to the lists in `tools/make_terrain.py`, `tools/bake.ts` and `src/places.ts`.
3. With the elevation tiles and Natural Earth files at hand:

        python3 tools/make_terrain.py HGT_DIR NATURAL_EARTH_DIR area.raw
        npm run bake -- area.raw

Changes to airports, buildings or the circuit need `npm run bake` again, as the ground is shaped there.

The game shows these credits under **Info and credits** in its menu.

## Develop

    npm ci
    npm run typecheck && npm test && npm run build
    python3 -m http.server -d dist    # then open http://localhost:8000

`dist/` is built by the Dockerfile and not committed. Plans are in [`REQUIREMENTS.md`](REQUIREMENTS.md).

## Landing

Coming towards any runway, from either end, green hoops show the glide path, the two needles follow that runway and a
line at the bottom says how fast to fly. After touchdown you get a mark out of 100 for sink rate, centreline, touchdown
point, speed and heading. The best mark per airfield and aircraft is kept in the browser.

## Time, weather, season

Chosen in the menu: day, evening or night; fine, clear, overcast, haze, rain or snowfall; summer, autumn or winter.
At night towns and runways are lit and there are stars. Snowfall turns the country to winter.

## Tasks

"Flight" at the top of the menu: free flight, or a task — landings in snow, at night, in a crosswind, a glider without
an engine, and ring courses against the clock over Vienna, the Red Bull Ring, the Grossglockner and the Wachau.
Up to three stars each; the best result is kept in the browser. R flies a task again.

## Air and other aircraft

On fine summer days warm columns of air rise under small clouds: the glider (key 5) climbs by circling there, and
its variometer beeps faster. Wind blowing against a hillside lifts too. At the airfields other aircraft fly circuits;
they are cyan dots on the map.

## Picture size

The scenery is drawn smaller, and the instruments kept sharp, if a machine cannot keep up. The menu's "Picture" row
fixes the size instead.

## Helicopter

The last aircraft (U, or in the menu) is a rescue helicopter. It lands anywhere that is flat enough. With the assist on:
W and S climb and sink, Up flies faster and Down slower (to a hover, then backwards), Left and Right turn, A and D step
sideways, hands off it holds height and speed. With the assist off (H) you fly the rotor yourself. Three rescue tasks
are in the menu.

## Red Bull Ring

Race cars lap the circuit, braking for the corners. A ring task in the menu flies one lap above them.
