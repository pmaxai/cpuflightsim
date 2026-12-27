import { FLEET } from '../src/aircraft';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checked, DEFAULT_CHOICE, menuKey, rows, type Menu } from '../src/menu';
import { PLACES } from '../src/places';

const press = (m: Menu, ...codes: string[]) => codes.reduce((state, code) => menuKey(state, code).menu, m);
const fresh: Menu = { choice: DEFAULT_CHOICE, row: 'start', flying: false };

test('the whole menu works with arrows, Enter and Esc', () => {
  const m = press(fresh, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight'); // past Help, Info, the task, to the place
  assert.equal(m.row, 'place');
  assert.equal(m.choice.place, PLACES[1].id);
  const plane = press(m, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft');
  assert.equal(plane.choice.plane, FLEET.length - 1);
  assert.equal(menuKey(plane, 'Enter').action, 'start');
  assert.equal(menuKey(fresh, 'Escape').action, undefined, 'nothing to go back to yet');
});

test('choosing the destination\'s airport as the start moves the destination on', () => {
  const m = press({ ...fresh, row: 'airport' }, 'ArrowRight');
  assert.equal(m.choice.airport, 1);
  assert.notEqual(m.choice.destination, 1);
});

test('a flight in progress can be continued', () => {
  const m: Menu = { ...fresh, flying: true, row: 'continue' };
  assert.equal(rows(m)[0], 'continue');
  assert.equal(menuKey(m, 'Enter').action, 'continue');
  assert.equal(menuKey({ ...m, row: 'wind' }, 'Escape').action, 'continue');
});

test('a stored choice that no longer fits is repaired', () => {
  assert.deepEqual(checked({ place: 'gone', airport: 99, plane: -1, wind: 1 }), { ...DEFAULT_CHOICE, wind: 1 });
  assert.deepEqual(checked(null), DEFAULT_CHOICE);
});

test('every place lists the airports its world has', () => {
  for (const p of PLACES.filter(p => !p.real)) assert.deepEqual(p.create(null).airports.map(a => a.code), p.airports.map(a => a.code));
});

test('the credits open from the menu and close again', () => {
  let m = menuKey({ choice: checked(null), row: 'info', flying: false }, 'Enter').menu;
  assert.ok(m.info);
  assert.ok(menuKey(m, 'ArrowDown').menu.info);
  m = menuKey(m, 'Escape').menu;
  assert.ok(!m.info && m.row === 'info');
});
