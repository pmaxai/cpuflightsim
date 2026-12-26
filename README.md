# CPU Flight Sim

A small browser flight sim that renders on the CPU only: no WebGL, no WebGPU. A software renderer draws hills, water, trees, a city and an airport across several CPU threads.

## Play

**Single file:** download [`dist/flight-sim.html`](dist/flight-sim.html) and open it in a browser.

**Docker:** download [`docker-compose.yml`](docker-compose.yml), then in its folder run `docker compose up -d` and open <http://localhost:8080>. Stop with `docker compose down`.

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
| Space | Wheel brakes; airbrake in flight (jets) |
| R | Restart |
| G | View distance: 12, 18, 7 km |
| T | Rendering threads (4 is the default) |
| 1 / 2 / 3 / 4 | Trainer, aerobatic, jet fighter, airliner (restarts on the runway) |
| B | Afterburner (jet fighter) |

## Flying it

The jets are fly-by-wire: let go and they hold their flight path, so there is no trimming. The airliner will not bank past 40 degrees. Raise flaps with V once you are climbing.

For the two propeller planes:

- **Take off:** full throttle, at about 100 km/h hold Down for a second, then let go.
- **Cruise:** trim down with Q until it stops climbing (the aerobatic plane needs several taps).
- **Land:** reduce throttle, add flaps, approach at about 120 km/h, and raise the nose gently just above the runway. Touch down at less than 3 m/s sink.
- **Stall:** if STALL appears, let go of Down and add throttle.

The top right shows thread count, view distance, canvas size, frames per second and the time the sim's own code takes per frame.

## Develop

    npm ci
    npm run typecheck && npm test && npm run build

`dist/flight-sim.html` is committed; CI fails if it does not match the source. Plans are in [`REQUIREMENTS.md`](REQUIREMENTS.md).
