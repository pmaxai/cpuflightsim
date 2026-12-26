# CPU Flight Sim

A small browser flight sim that renders on the CPU only: no WebGL, no WebGPU.

## Play

**Single file:** download [`dist/flight-sim.html`](dist/flight-sim.html) and open it in a browser.

**Docker:** download [`docker-compose.yml`](docker-compose.yml), then in its folder run `docker compose up -d` and open <http://localhost:8080>. Stop with `docker compose down`.

## Controls

W/S throttle, Down/Up nose up/down, Left/Right bank, A/D rudder, Space brake, R restart.

The top right shows canvas size, frames per second and the time the sim's own code takes per frame.

## Develop

    npm ci
    npm run typecheck && npm test && npm run build

`dist/flight-sim.html` is committed; CI fails if it does not match the source. Plans are in [`REQUIREMENTS.md`](REQUIREMENTS.md).
