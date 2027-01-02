# CPU Flight Sim

A browser flight sim that draws everything on the CPU: no WebGL, no WebGPU, no login. It is for machines where
hardware acceleration is off. A software renderer draws the landscape across several CPU threads.

You fly over **from Vienna to Rome, Barcelona and Berlin,** as one seamless map with real terrain, or over a small invented world.

## Run

Download [`docker-compose.yml`](docker-compose.yml), then in its folder run `docker compose up -d` and open
<http://localhost:8080>. Update with `docker compose pull && docker compose up -d`, stop with `docker compose down`.

**On a website:** the container is a plain static web server on port 80 (published on 127.0.0.1:8080 by the compose
file). Put your reverse proxy with HTTPS in front of it. The page is small; the terrain (a small overview, then tiles
along the flight path, about 500 MB if one flew everywhere) is fetched as needed and cached by the browser.

## What is in it

- **Aircraft (11):** trainer, aerobatic plane, jet fighter, airliner, motor glider, turboprop, business jet,
  interceptor, transport, a rescue helicopter and Concorde (with its drooping nose), with position lamps, flashing strobes and a beacon.
- **Airfields (45):** Vienna Schwechat, Vöslau, Wiener Neustadt, Mariazell, Zeltweg, Graz, Klagenfurt, Linz, Salzburg,
  Innsbruck, Wels, Zell am See, St. Johann, Lienz, Hohenems, Punitz, Bozen, Trieste Ronchi (for Grado), Venice Marco Polo, Venice Lido, Bologna, Ferrara, Pisa,
  Florence, Rome Fiumicino, Ciampino and Urbe, Ancona, Genoa, Turin, Milan Linate, Geneva, Nice, Marseille,
  Montpellier, Girona, Barcelona El Prat and Sabadell, Munich, Nuremberg, Prague, Dresden,
  Leipzig, Berlin Brandenburg, Strausberg and Schönhagen.
- **Sights:** the Red Bull Ring with race cars lapping it, its campsites and a helicopter pad (floodlit at night, as are the big sights), castles, abbeys and churches, Vienna's towers and giant
  wheel, the Bergisel ski jump; Grado's old town, Aquileia, Miramare and St Mark's in Venice; in Rome the Colosseum, St Peter's, the Pantheon,
  Castel Sant'Angelo and the Vittoriano; Florence, Siena, Pisa's leaning tower, Assisi, Orvieto and San Marino; in Barcelona the Sagrada Familia, the Torre Glories, the W hotel, Montjuïc, Camp Nou
  and Tibidabo, with Montserrat behind; Carcassonne, Avignon, Marseille, Genoa, Turin and Milan on the way; in Berlin the television tower, the Brandenburg
  Gate, the Reichstag, the victory column and the Olympic stadium; Prague, Dresden, Leipzig, Munich and Neuschwanstein. Summits and sights are named in the view.
- **Real map:** every road down to the lesser through roads, the railways, the rivers, some forty million buildings, and
  where the woods, fields and towns are, from OpenStreetMap (Austria, Switzerland, northern and central Italy, southern France, Corsica, Catalonia, Czechia and eastern Germany). Cars, lorries and trains run on
  them (lamps only at night). Cable cars run up thirteen of the best known mountains, on fine days there are hot-air balloons, and sailing
  boats on the larger lakes.
- **Exploring:** fly close by a summit or a sight to collect it. The whole map (M) shows which are left, the menu counts
  them.
- **Time, weather, season:** day, evening or night; fine, clear, overcast, haze, rain or snowfall; summer, autumn
  or winter; calm, light, moderate or gusty wind.
- **Tasks:** a flight school for beginners, landings in snow, at night and in a crosswind, a glider without an engine, ring courses against the
  clock, helicopter rescues in the mountains and a race weekend at the Ring (shuttle, TV helicopter, medical flight). Up to three stars each.

## Menu

The game starts in a menu (on the first visit, after a short "How to fly" page). Arrows choose, Enter confirms.
"Flight" picks free flight or a task. "Troubles" (off unless chosen) lets an engine fail or the fuel run low in free
flight, and "Radio" shows what the tower says. "Picture" fixes how finely the scenery is drawn (automatic by default) and
"Names" switches the labels in the view off. **Esc** pauses a flight and opens the menu again. Your choice, best
marks and task results are kept in the browser.

## Controls

A keyboard is needed.

| Key | Action |
|---|---|
| W / S | Throttle up / down |
| Down / Up | Nose up / down |
| Left / Right | Bank; keep holding to roll all the way round |
| A / D | Rudder |
| E / Q | Trim nose up / down (without the assist) |
| F / V | Flaps down / up |
| Space | Brakes; on the jets also airbrake and spoilers |
| B | Afterburner (jet fighter) |
| H | Flight assist on / off (propeller planes and helicopter) |
| Z | Autopilot (in the air): off, hold, navigate, land |
| . | Time-lapse: 8 times as fast, while the autopilot flies |
| P | Next destination |
| 1 to 6, U | Change aircraft (restarts on the runway); U steps through all of them |
| 7 / 8 / 9 | Restart at Vöslau, Schwechat or Mariazell (the first three in the list) |
| R | Restart, or fly the task again |
| N | Wind |
| C | Camera: front, cockpit, chase, flyby |
| J / L, I / K, O | Chase view: look around, up or down, reset |
| Enter | Watch the last half minute again; Enter or Esc flies on |
| M | Map: corner, whole map, off |
| 0 | Landing hoops off / on |
| X | Terrain detailed / simple, as in the menu (simple needs far less CPU) |
| G | View distance: 12, 18, 7 km |
| Y | Sound off / on (volume: in the menu) |
| Esc | Pause and menu |

The menu also has **Draw ahead** (on by default): the next picture is begun while the last one is shown, which gives
more pictures a second at the price of controls that answer one picture later.

**Threads** in the menu sets how many processor threads draw, up to 16. Detailed and simple terrain each keep their
own number. Automatic takes half the processor's threads (at most 8) for detailed terrain and 4 for simple.

## Flying it

With the assist on (and always in the jets), letting go of the arrows holds the flight path, so there is no trimming,
and turns are coordinated for you.

- **Take off:** full throttle, hold Down briefly at the speed the message names, then let go. Raise flaps with V.
- **Height:** ALT is above sea level, HEIGHT is above the ground under you and reads 0 on touchdown.
- **Land:** coming towards any runway, from either end, green hoops show the glide path, two needles follow that
  runway (fly towards the pink diamonds) and a line at the bottom says how fast to fly. The four lamps beside the
  runway show two white and two red when you are on the path. After touchdown you get a mark out of 100.
- **Autopilot:** holds height, heading and speed; Up/Down, Left/Right and W/S change them. Press Z again (NAV) and it
  flies to the destination, climbs over mountains on the way, comes down and lines up 12 km out. Press Z a third time
  (LAND) and it also lands, brakes and stops. If it is too high it flies out and tries again, and where a mountain is
  too steep to climb straight over, it circles to gain height first. It does not land at
  Lienz (LOKL), where hills stand around the field; St. Johann in Tirol it approaches from the other end. It can misjudge narrow valleys (the Inn
  valley around Innsbruck) and very high mountains, so keep an eye on it there.
- **Glider (key 5):** on fine summer days warm air rises under small clouds. Circle there; the beeps quicken.
  Wind against a hillside lifts too.
- **Helicopter:** lands anywhere flat enough. W and S climb and sink, Up flies faster, Down slower (to a hover, then
  backwards), Left and Right turn, A and D step sideways; hands off it holds height and speed. With the assist off
  you fly the rotor yourself.

In the realistic look the clouds throw shadows on the land, woods throw them along their edges, and the distance turns
bluish and soft.

The top right shows canvas size, frames per second, the time the sim's own code takes per frame, thread count and
view distance.

High up one sees further: from 10 km some 180 km, at 14 km and above 250 km. The land out there is drawn in large plain
pieces, which costs little. The earth curves away, the horizon sinks below the level of the eye and the sky above turns
from a bright rim through blue into dark. Menu **Horizon**: *curved* draws the curve stronger than real when high up,
*true to life* draws it as large as it is, which at these heights is only a slight bow.

## Aerobatics

Over the Red Bull Ring, in the interceptor, jet fighter or aerobatic plane, figures are recognised as you fly them and
scored: roll, barrel roll, loop, Immelmann, Split-S, knife edge, inverted flight, low pass (also inverted), vertical
climb and tight circle. There is no programme. Lower (under 400 m, 150 m, 60 m) and cleaner pays more; the same figure
again pays less. A run is counted when you land or have been outside the arena (4 km around, 2000 m high) for 12 s; a
crash loses it. The best score per aircraft is kept in the browser.

Start above the ring with the menu's **Flight** setting, or just fly there. **,** smoke on and off, **T** watch the best
run of this visit (it is not kept after closing the page).

## What is real and what is not

Terrain (75 m), roads, railways, rivers, lakes, the outlines and places of buildings, woods and fields, and the
circuit's outline are real. How all of it looks is invented: the textures, the colours and shapes of houses, airfield
layouts and most landmarks. Small streams and farm tracks are missing. **Not for real navigation.**

## Credits

- Heights: Sonny's LiDAR Digital Terrain Models of Europe, <https://sonny.4lima.de>, licensed
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed here: resampled to 75 m, water and airfields
  levelled.
- Heights and water outside 46°–50° north, 9°–18° east: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space
  GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Rivers, lakes and built-up areas: [Natural Earth](https://www.naturalearthdata.com/), public domain, with some
  towns and lakes added by hand.
- Roads, railways, rivers, buildings, woods and fields: © [OpenStreetMap](https://www.openstreetmap.org/copyright)
  contributors, Open Database License (ODbL) 1.0, from the extracts of Geofabrik.
- Circuit outline: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), Copyright (c) 2019-2025 Tomislav
  Bacinger, MIT licence. The sim is not affiliated with the circuit or its owner; no logos are used.

The game shows these under **Info and credits** in its menu. Keep them visible on a website.

## Develop

    npm ci
    npm run typecheck && npm test && npm run build
    python3 -m http.server -d dist    # then open http://localhost:8000

`dist/` is built by the Dockerfile and not committed. Pushing to `main` tests and publishes the image. How the code
is laid out and what is planned: [`REQUIREMENTS.md`](REQUIREMENTS.md).

## Extending the map

1. Describe places in `places/<region>.json` (see [`places/styria.json`](places/styria.json)): airfields, landmarks,
   town names, rings. Widen `bounds` in [`places/austria.json`](places/austria.json) if needed.
2. For a new file, add it to the lists in `tools/make_terrain.py`, `tools/bake.ts` and `src/places.ts`. Add new
   airfields at the end: a visitor's stored choice is a place in that list.
3. With the elevation tiles and Natural Earth files at hand:

        python3 tools/make_terrain.py HGT_DIR NATURAL_EARTH_DIR area.raw
        npm run bake -- area.raw OSM_DIR
        npm run osm -- OSM_DIR

`HGT_DIR` holds Sonny's tiles and, outside 46°–50° north, 9°–18° east, those of the branch `heights` (unpacked; made by the same
GitHub job from Copernicus, with a `.wbm` water mask beside each). The map's projection (Lambert conformal conic,
[`src/geo.ts`](src/geo.ts), [`tools/geo.py`](tools/geo.py)) is true in shape and within a percent in distance from
Barcelona to Berlin.

`OSM_DIR` holds the folders of the branch `osm-regions`, one per extract, which a GitHub job makes from
OpenStreetMap (`.github/workflows/mapdata.yml`; push to the branch `fetch-mapdata` to run it again). Without
`OSM_DIR`, roads and rivers are worked out from the heights instead.

`data/` is not committed. The built map lives on the branch `map` (`tools/push_map.sh area.raw` puts it there),
from where the publishing job takes it; it makes `data/austria-osm/` itself. To work on the game:

    git fetch origin map && git archive FETCH_HEAD austria | tar -x -C data

Changes to airfields, buildings or the circuit need `npm run bake` again, as the ground is shaped there.
