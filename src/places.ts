import austria from '../places/austria.json';
import italy from '../places/italy.json';
import rome from '../places/rome.json';
import barcelona from '../places/barcelona.json';
import berlin from '../places/berlin.json';
import south from '../places/south.json';
import southtyrol from '../places/southtyrol.json';
import styria from '../places/styria.json';
import vienna from '../places/vienna.json';
import west from '../places/west.json';
import { createRealWorld, type Base } from './realworld';
import { createWorld, type World } from './world';

/** Everything the menu lists. */
export interface Place {
  id: string; name: string; about: string; credit?: string;
  airports: { code: string; name: string; note: string; short?: boolean }[]; // short: not for the jets
  real: boolean;                  // needs data/<id>/
  create(base: Base | null): World;
}

export const PLACES: Place[] = [
  {
    id: austria.id, name: austria.name, about: austria.about, credit: austria.credit, real: true,
    airports: [...vienna.airports, ...styria.airports, ...west.airports, ...south.airports, ...southtyrol.airports, ...italy.airports, ...rome.airports, ...barcelona.airports, ...berlin.airports], // in the order of tools/bake.ts
    create: base => createRealWorld(base!),
  },
  {
    id: 'fictional', name: 'Fictional world', about: 'Invented hills, coast and mountains', real: false,
    airports: [
      { code: 'VAL', name: 'Valley Field', note: '2.3 km, among hills' },
      { code: 'INT', name: 'Coast International', note: 'two runways, 3.6 km' },
      { code: 'MTN', name: 'Mountain Strip', note: '700 m, sloping, 900 m up', short: true },
    ],
    create: createWorld,
  },
];
export const placeById = (id: string) => PLACES.find(p => p.id === id) ?? PLACES[0];
