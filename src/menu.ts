import { FLEET } from './aircraft';
import { TROUBLES } from './events';
import { WINDS } from './flight';
import { placeById, PLACES } from './places';
import { SEASONS, TIMES, WEATHERS } from './weather';
import { bestText, MISSIONS } from './missions';
import { visitedText } from './explore';

/** What the next flight will be. */
export interface Choice { mission: number; place: string; airport: number; destination: number; plane: number; wind: number; sound: number; time: number; weather: number; season: number; picture: number; names: number; troubles: number; radio: number; terrain: number; motion: number; ahead: number; threads: number; threadsSimple: number; horizon: number }
export type Row = 'continue' | 'mission' | 'place' | 'airport' | 'destination' | 'plane' | 'wind' | 'time' | 'weather' | 'season' | 'troubles' | 'radio' | 'sound' | 'picture' | 'terrain' | 'threads' | 'motion' | 'ahead' | 'horizon' | 'names' | 'start' | 'help' | 'info';
export interface Menu { choice: Choice; row: Row; flying: boolean; info?: boolean; help?: boolean } // flying: there is a flight to go back to

export const DEFAULT_CHOICE: Choice = { mission: 0, place: PLACES[0].id, airport: 0, destination: 1, plane: 0, wind: 0, sound: 2, time: 0, weather: 0, season: 0, picture: 0, names: 0, troubles: 0, radio: 0, terrain: 0, motion: 0, ahead: 0, threads: 0, threadsSimple: 0, horizon: 0 };
/** Width in pixels the scenery is drawn at; 0: chosen by how fast the machine is. */
export const PICTURES = [['automatic', 0], ['full', 1280], ['medium', 960], ['fast', 640]] as const;
/** The ground: with a texture at every pixel, or in plain colours, which takes far less computing. */
export const TERRAINS = ['detailed', 'simple'] as const;
/** Pictures at even intervals, or each as soon as it is made. */
export const MOTIONS = ['steady', 'fastest'] as const;
/** The next picture begun while the last is shown: more of them, each one picture later. */
export const AHEADS = ['on', 'off'] as const;
/** How the round earth shows from high up, and by how much its curve is drawn: more than real, or as it is. */
export const HORIZONS = [['curved', 7], ['true to life', 1]] as const;
/** Threads that draw: a number, or 0 for automatic. Detailed and simple terrain each keep their own. */
export const THREADS = [0, 1, 2, 4, 6, 8, 12, 16];
export const cores: number = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
/** The numbers that can be chosen on a processor with `n` threads of its own. */
export const threadChoices = (n: number): number[] => THREADS.filter(t => t <= Math.max(2, n));
/**
 * How many threads to draw with. Automatic: detailed terrain has work for half the processor's threads,
 * simple terrain gains nothing beyond four.
 */
export function threadCount(c: Choice, n: number): number {
  const set = c.terrain ? c.threadsSimple : c.threads, most = Math.max(2, n);
  return Math.min(most, set || (c.terrain ? 4 : Math.min(8, Math.max(4, Math.floor(n / 2)))));
}
export const SOUNDS = [['off', 0], ['quiet', 0.15], ['normal', 0.4], ['loud', 0.9]] as const;
/** A set task decides everything but the sound. */
export const rows = (m: Menu): Row[] => [...(m.flying ? ['continue' as const] : []), 'mission',
  ...(m.choice.mission ? [] : ['place', 'airport', 'destination', 'plane', 'wind', 'time', 'weather', 'season', 'troubles'] as const), 'radio', 'sound', 'picture', 'terrain', 'threads', 'motion', 'ahead', 'horizon', 'names', 'start', 'help', 'info'];

/** Whose work the sim shows: title, text, link. The licences ask for these to be given. */
const INFO: [string, string, string?][] = [
  ['Heights', "Sonny's LiDAR Digital Terrain Models of Europe, licensed CC BY 4.0 (creativecommons.org/licenses/by/4.0). Changed: resampled to 75 m; water, airports and the circuit levelled.", 'https://sonny.4lima.de'],
  ['Heights and water south of 46° north and west of 9° east', 'Copernicus DEM GLO-30, (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved. Changed: resampled to 75 m, flat land smoothed.', 'https://dataspace.copernicus.eu'],
  ['Rivers, lakes and built-up areas', 'Natural Earth, public domain.', 'https://www.naturalearthdata.com'],
  ['Roads, rivers, buildings, woods and fields', '(c) OpenStreetMap contributors, Open Database License (ODbL) 1.0 (openstreetmap.org/copyright), from the extracts of Geofabrik. Changed: simplified, rasterised to 75 m, buildings reduced to boxes.', 'https://www.openstreetmap.org/copyright'],
  ['Circuit outline', 'bacinger/f1-circuits, Copyright (c) 2019-2025 Tomislav Bacinger, MIT License. The sim is not affiliated with the circuit or its owner.', 'https://github.com/bacinger/f1-circuits'],
  ['The sim', 'CPU Flight Sim, Apache License 2.0. The look of fields, woods, streets and buildings is invented. Not for real navigation.', 'https://github.com/pmaxai/cpuflightsim'],
];

/** How to fly, in the order one needs it. */
const HELP: [string, string][] = [
  ['Take off', 'Hold W for power. When fast enough (the line at the top says how fast), hold the Down arrow for a moment.'],
  ['Fly', 'Arrows steer: Down raises the nose, Up lowers it, Left and Right bank. A and D: rudder. W and S: throttle. F and V: flaps.'],
  ['Land', 'Coming towards a runway, fly through the green hoops at the speed named near the bottom. Touch down gently. Space brakes.'],
  ['Helicopter', 'W and S climb and sink. Up flies faster, Down slower, then backwards. Left and Right turn, A and D step sideways.'],
  ['Look around', 'C camera (J L I K turn the outside view, O resets it), Enter replay, M map, G view distance, X simple or detailed terrain (also in the menu).'],
  ['Long trips', 'P picks where to go, Z lets the autopilot fly there, and the full stop (.) lets time run 8 times as fast. It drops back near the destination or when the autopilot lets go. You can also start at any airfield from the menu.'],
  ['Aerobatics', 'Over the Red Bull Ring in the interceptor, jet fighter or aerobatic plane, figures score: roll, barrel roll, loop, Immelmann, Split-S, knife edge, inverted, low passes, vertical climb, tight circle. Lower and cleaner pays more, repeats pay less. Leave the ring or land to count the run; a crash loses it. The comma key switches the smoke, T shows your best run.'],
  ['Troubles', 'Only if chosen in the menu: an engine fails or fuel runs low. The nearest airfield becomes your destination. Stopping on an airfield refuels and repairs.'],
  ['Help from the aircraft', 'Z autopilot in the air (not for the helicopter); press again to fly to the destination, once more to land there too. P next destination, H flight assist (propeller planes, helicopter), 0 landing hoops.'],
  ['More', 'U or 1 to 6 change aircraft. 7 8 9 restart at Vöslau, Schwechat or Mariazell. B afterburner (jet fighter, interceptor, Concorde), N wind, R restart, Y sound, Esc menu. A task fixes aircraft, airfield and wind.'],
];

/** A stored or half-valid choice made safe to use. */
export function checked(c: Partial<Choice> | null): Choice {
  const out = { ...DEFAULT_CHOICE, ...c };
  const place = placeById(out.place);
  const index = (v: number, n: number, or: number) => (Number.isInteger(v) && v >= 0 && v < n ? v : or);
  return {
    mission: index(out.mission, MISSIONS.length + 1, 0),
    place: place.id,
    airport: index(out.airport, place.airports.length, 0),
    destination: index(out.destination, place.airports.length, 1 % place.airports.length),
    plane: index(out.plane, FLEET.length, 0),
    wind: index(out.wind, WINDS.length, 0),
    sound: index(out.sound, SOUNDS.length, DEFAULT_CHOICE.sound),
    time: index(out.time, TIMES.length, 0),
    weather: index(out.weather, WEATHERS.length, 0),
    season: index(out.season, SEASONS.length, 0),
    picture: index(out.picture, PICTURES.length, 0),
    terrain: index(out.terrain, TERRAINS.length, 0),
    motion: index(out.motion, MOTIONS.length, 0),
    ahead: index(out.ahead, AHEADS.length, 0),
    horizon: index(out.horizon, HORIZONS.length, 0),
    threads: THREADS.includes(out.threads) ? out.threads : 0,
    threadsSimple: THREADS.includes(out.threadsSimple) ? out.threadsSimple : 0,
    names: index(out.names, 2, 0),
    troubles: index(out.troubles, TROUBLES.length, 0),
    radio: index(out.radio, 2, 0),
  };
}

/** One key press: the menu afterwards, and what to do. */
export function menuKey(m: Menu, code: string): { menu: Menu; action?: 'start' | 'continue' } {
  const enter = code === 'Enter' || code === 'NumpadEnter';
  if (m.info || m.help) return { menu: enter || code === 'Escape' ? { ...m, info: false, help: false } : m };
  if (enter && m.row === 'help') return { menu: { ...m, help: true } };
  if (enter && m.row === 'info') return { menu: { ...m, info: true } };
  const list = rows(m), at = Math.max(0, list.indexOf(m.row));
  const step = (code === 'ArrowDown' ? 1 : code === 'ArrowUp' ? -1 : 0);
  if (step) return { menu: { ...m, row: list[(at + step + list.length) % list.length] } };
  if (code === 'Escape') return { menu: m, action: m.flying ? 'continue' : undefined };
  if (enter) return { menu: m, action: m.row === 'continue' ? 'continue' : 'start' };
  const turn = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
  if (!turn) return { menu: m };
  const c = { ...m.choice }, airports = placeById(c.place).airports.length;
  const next = (v: number, n: number) => (v + turn + n) % n;
  if (m.row === 'mission') c.mission = next(c.mission, MISSIONS.length + 1);
  if (m.row === 'place') {
    c.place = PLACES[next(PLACES.findIndex(p => p.id === c.place), PLACES.length)].id;
    c.airport = 0;
    c.destination = 1;
  }
  if (m.row === 'airport') {
    c.airport = next(c.airport, airports);
    if (c.destination === c.airport) c.destination = (c.airport + 1) % airports; // somewhere else
  }
  if (m.row === 'destination') c.destination = next(c.destination, airports);
  if (m.row === 'plane') c.plane = next(c.plane, FLEET.length);
  if (m.row === 'wind') c.wind = next(c.wind, WINDS.length);
  if (m.row === 'time') c.time = next(c.time, TIMES.length);
  if (m.row === 'weather') c.weather = next(c.weather, WEATHERS.length);
  if (m.row === 'season') c.season = next(c.season, SEASONS.length);
  if (m.row === 'picture') c.picture = next(c.picture, PICTURES.length);
  if (m.row === 'terrain') c.terrain = next(c.terrain, TERRAINS.length);
  if (m.row === 'threads') {
    const key = c.terrain ? 'threadsSimple' : 'threads', list = threadChoices(cores);
    c[key] = list[next(Math.max(0, list.indexOf(c[key])), list.length)];
  }
  if (m.row === 'motion') c.motion = next(c.motion, MOTIONS.length);
  if (m.row === 'ahead') c.ahead = next(c.ahead, AHEADS.length);
  if (m.row === 'horizon') c.horizon = next(c.horizon, HORIZONS.length);
  if (m.row === 'names') c.names = next(c.names, 2);
  if (m.row === 'troubles') c.troubles = next(c.troubles, TROUBLES.length);
  if (m.row === 'radio') c.radio = next(c.radio, 2);
  if (m.row === 'sound') c.sound = next(c.sound, SOUNDS.length);
  return { menu: { ...m, choice: checked(c) } };
}

/** The menu as page elements; the mouse works too. `press` receives key codes. */
export function showMenu(root: HTMLElement, m: Menu | null, press: (row: Row, code: string) => void, busy = ''): void {
  root.style.display = m ? 'flex' : 'none';
  root.textContent = '';
  if (!m) return;
  const c = m.choice, place = placeById(c.place);
  const add = (parent: HTMLElement, tag: string, text = '', style = '') => {
    const e = parent.appendChild(document.createElement(tag));
    e.textContent = text;
    e.style.cssText = style;
    return e;
  };
  const box = add(root, 'div', '', 'background:rgba(12,20,32,.92);border:1px solid #567;border-radius:8px;padding:12px 24px;width:min(600px,92vw);max-height:96vh;overflow:auto');
  add(box, 'div', m.info ? 'Info' : m.help ? 'How to fly' : 'CPU Flight Sim', 'font-size:24px;margin-bottom:12px');
  if (m.help) {
    for (const [title, text] of HELP) {
      add(box, 'div', title, 'color:#9bd;margin-top:10px');
      add(box, 'div', text, 'font-size:13px;line-height:1.5');
    }
    const back = add(box, 'div', 'Got it', 'text-align:center;padding:8px;margin-top:14px;border-radius:4px;cursor:pointer;background:#2d8a4e');
    back.onclick = () => press('help', 'Enter');
    add(box, 'div', 'Enter or Esc closes this. A keyboard is needed to fly.', 'font-size:13px;margin-top:6px;color:#cde');
    return;
  }
  if (m.info) {
    for (const [title, text, link] of INFO) {
      add(box, 'div', title, 'color:#9bd;margin-top:10px');
      add(box, 'div', text, 'font-size:13px;line-height:1.5');
      if (link) {
        const a = add(box, 'a', link, 'font-size:12px;color:#8ab4f8') as HTMLAnchorElement;
        a.href = link;
        a.target = '_blank';
        a.rel = 'noopener';
      }
    }
    const back = add(box, 'div', 'Back', 'text-align:center;padding:8px;margin-top:14px;border-radius:4px;cursor:pointer;background:#2d8a4e');
    back.onclick = () => press('info', 'Enter');
    add(box, 'div', 'Enter or Esc goes back', 'font-size:13px;margin-top:6px;color:#cde');
    return;
  }
  let chosen: HTMLElement | undefined;
  const field = (row: Row, label: string, value: string, note: string) => {
    const on = m.row === row;
    const line = add(box, 'div', '', `display:flex;gap:10px;padding:2px 8px;border-radius:4px;cursor:pointer;background:${on ? '#2d5f9a' : 'transparent'}`);
    add(line, 'span', label, 'width:110px;flex:none;color:#9bd');
    const arrow = (text: string, code: string) => {
      const a = add(line, 'span', text, `visibility:${on ? 'visible' : 'hidden'}`);
      a.onclick = e => { e.stopPropagation(); press(row, code); };
    };
    arrow('<', 'ArrowLeft');
    add(line, 'span', value, 'flex:1;text-align:center');
    arrow('>', 'ArrowRight');
    line.onclick = () => press(row, 'ArrowRight');
    if (on) chosen = line;
    // explanations only where one is choosing, so that the whole menu fits on the screen
    if (note && (on || row === 'mission' || note.includes('Too short'))) add(box, 'div', note, 'font-size:12px;color:#8a9bb0;margin:0 8px 4px 128px');
  };
  const button = (row: Row, text: string) => {
    const b = add(box, 'div', text, `text-align:center;padding:8px;margin:6px 0;border-radius:4px;cursor:pointer;background:${m.row === row ? '#2d8a4e' : '#26384d'}`);
    b.onclick = () => press(row, 'Enter');
    if (m.row === row) chosen = b;
  };
  if (m.flying) button('continue', 'Continue flight');
  const task = MISSIONS[c.mission - 1];
  field('mission', 'Flight', task ? task.name : 'free flight', task ? `${task.about} ${FLEET[task.plane].name}. ${bestText(task)}` : `Or choose a task with left and right. ${visitedText()}`);
  if (!task) {
  field('place', 'Place', place.name, place.about);
  field('airport', 'Start at', `${place.airports[c.airport].code} ${place.airports[c.airport].name}`,
    place.airports[c.airport].note + (FLEET[c.plane].long && place.airports[c.airport].short ? '. Too short for this aircraft!' : ''));
  field('destination', 'Fly to', `${place.airports[c.destination].code} ${place.airports[c.destination].name}`, place.airports[c.destination].note);
  field('plane', 'Aircraft', FLEET[c.plane].name, '');
  field('wind', 'Wind', WINDS[c.wind].speed ? `${Math.round(WINDS[c.wind].speed * 3.6)} km/h from ${WINDS[c.wind].from}${WINDS[c.wind].gust ? ', gusty' : ''}` : 'calm', '');
  field('time', 'Time', TIMES[c.time], '');
  field('weather', 'Weather', WEATHERS[c.weather], '');
  field('season', 'Season', SEASONS[c.season], c.weather === 5 && c.season !== 2 ? 'Snowfall brings winter with it' : '');
  field('troubles', 'Troubles', TROUBLES[c.troubles], c.troubles ? 'Something may go wrong on the way' : 'Just fly');
  }
  field('radio', 'Radio', c.radio ? 'off' : 'tower messages', '');
  field('sound', 'Sound', SOUNDS[c.sound][0], 'Y mutes in flight');
  field('picture', 'Picture', PICTURES[c.picture][0], c.picture ? '' : 'Drawn coarser only if the machine cannot keep up');
  field('terrain', 'Terrain', TERRAINS[c.terrain], c.terrain ? 'Plain colours: much faster. X switches in flight' : 'Textured ground and sky. Choose simple if flying stutters');
  const own = c.terrain ? c.threadsSimple : c.threads;
  field('threads', 'Threads', own ? `${threadCount(c, cores)}` : `automatic (${threadCount(c, cores)})`,
    `For ${TERRAINS[c.terrain]} terrain; the other kind has its own. This processor has ${cores}`);
  field('motion', 'Motion', MOTIONS[c.motion], c.motion ? 'Every picture at once: more of them, unevenly spaced' : 'Evenly spaced: 30 a second, or 60 if there is time for it');
  field('ahead', 'Draw ahead', AHEADS[c.ahead], c.ahead ? 'The controls answer soonest' : 'Smoother and faster; the controls answer one picture later');
  field('horizon', 'Horizon', HORIZONS[c.horizon][0], c.horizon ? 'The earth curves as it really does: only slightly' : 'High up the earth curves more strongly than it really would');
  field('names', 'Names', c.names ? 'off' : 'on', c.names ? '' : 'Summits and sights are named in the view');
  button('start', m.flying ? 'Start new flight' : 'Fly');
  add(box, 'div', busy || 'Arrows choose, Enter confirms' + (m.flying ? ', Esc continues' : '. Esc opens this menu in flight'), 'font-size:13px;margin-top:6px;color:#cde');
  button('help', 'How to fly');
  button('info', 'Info and credits');
  (chosen as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }); // on a low window the menu scrolls
}
