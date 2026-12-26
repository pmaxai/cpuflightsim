import { FLEET } from './aircraft';
import { WINDS } from './flight';
import { placeById, PLACES } from './places';

/** What the next flight will be. */
export interface Choice { place: string; airport: number; destination: number; plane: number; wind: number }
export type Row = 'continue' | 'place' | 'airport' | 'destination' | 'plane' | 'wind' | 'start';
export interface Menu { choice: Choice; row: Row; flying: boolean } // flying: there is a flight to go back to

export const DEFAULT_CHOICE: Choice = { place: PLACES[0].id, airport: 0, destination: 1, plane: 0, wind: 0 };
export const rows = (m: Menu): Row[] => [...(m.flying ? ['continue' as const] : []), 'place', 'airport', 'destination', 'plane', 'wind', 'start'];

/** A stored or half-valid choice made safe to use. */
export function checked(c: Partial<Choice> | null): Choice {
  const out = { ...DEFAULT_CHOICE, ...c };
  const place = placeById(out.place);
  const index = (v: number, n: number, or: number) => (Number.isInteger(v) && v >= 0 && v < n ? v : or);
  return {
    place: place.id,
    airport: index(out.airport, place.airports.length, 0),
    destination: index(out.destination, place.airports.length, 1 % place.airports.length),
    plane: index(out.plane, FLEET.length, 0),
    wind: index(out.wind, WINDS.length, 0),
  };
}

/** One key press: the menu afterwards, and what to do. */
export function menuKey(m: Menu, code: string): { menu: Menu; action?: 'start' | 'continue' } {
  const list = rows(m), at = Math.max(0, list.indexOf(m.row));
  const step = (code === 'ArrowDown' ? 1 : code === 'ArrowUp' ? -1 : 0);
  if (step) return { menu: { ...m, row: list[(at + step + list.length) % list.length] } };
  if (code === 'Escape') return { menu: m, action: m.flying ? 'continue' : undefined };
  if (code === 'Enter' || code === 'NumpadEnter') return { menu: m, action: m.row === 'continue' ? 'continue' : 'start' };
  const turn = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
  if (!turn) return { menu: m };
  const c = { ...m.choice }, airports = placeById(c.place).airports.length;
  const next = (v: number, n: number) => (v + turn + n) % n;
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
  const box = add(root, 'div', '', 'background:rgba(12,20,32,.92);border:1px solid #567;border-radius:8px;padding:18px 24px;width:min(600px,92vw);max-height:96vh;overflow:auto');
  add(box, 'div', 'CPU Flight Sim', 'font-size:24px;margin-bottom:12px');
  const field = (row: Row, label: string, value: string, note: string) => {
    const on = m.row === row;
    const line = add(box, 'div', '', `display:flex;gap:10px;padding:5px 8px;border-radius:4px;cursor:pointer;background:${on ? '#2d5f9a' : 'transparent'}`);
    add(line, 'span', label, 'width:110px;flex:none;color:#9bd');
    const arrow = (text: string, code: string) => {
      const a = add(line, 'span', text, `visibility:${on ? 'visible' : 'hidden'}`);
      a.onclick = e => { e.stopPropagation(); press(row, code); };
    };
    arrow('<', 'ArrowLeft');
    add(line, 'span', value, 'flex:1;text-align:center');
    arrow('>', 'ArrowRight');
    line.onclick = () => press(row, 'ArrowRight');
    add(box, 'div', note, 'font-size:12px;color:#8a9bb0;margin:0 8px 4px 128px;min-height:15px');
  };
  const button = (row: Row, text: string) => {
    const b = add(box, 'div', text, `text-align:center;padding:8px;margin:6px 0;border-radius:4px;cursor:pointer;background:${m.row === row ? '#2d8a4e' : '#26384d'}`);
    b.onclick = () => press(row, 'Enter');
  };
  if (m.flying) button('continue', 'Continue flight');
  field('place', 'Place', place.name, place.about);
  field('airport', 'Start at', `${place.airports[c.airport].code} ${place.airports[c.airport].name}`,
    place.airports[c.airport].note + (c.plane > 1 && place.airports[c.airport].short ? '. Too short for the jets!' : ''));
  field('destination', 'Fly to', `${place.airports[c.destination].code} ${place.airports[c.destination].name}`, place.airports[c.destination].note);
  field('plane', 'Aircraft', FLEET[c.plane].name, '');
  field('wind', 'Wind', WINDS[c.wind].speed ? `${Math.round(WINDS[c.wind].speed * 3.6)} km/h from ${WINDS[c.wind].from}` : 'calm', '');
  button('start', m.flying ? 'Start new flight' : 'Fly');
  add(box, 'div', busy || 'Arrows choose, Enter confirms' + (m.flying ? ', Esc continues' : '. Esc opens this menu in flight'), 'font-size:13px;margin-top:6px;color:#cde');
  if (place.credit) add(box, 'div', place.credit, 'font-size:11px;margin-top:6px;color:#789');
}
