import styria from '../places/styria.json';
import vienna from '../places/vienna.json';
import { createRealWorld, type PlaceSpec, type RealData } from './realworld';
import { createWorld, type World } from './world';

/** Everything the menu lists. A new real place is a JSON file, its data file, and a line here. */
export interface Place {
  id: string; name: string; about: string; credit?: string;
  airports: { code: string; name: string; note: string; short?: boolean }[]; // short: not for the jets
  real: boolean;                        // needs data/<id>.bin
  create(data: RealData | null): World; // changes the data: pass a copy
}

const real = (spec: PlaceSpec): Place => ({
  id: spec.id, name: spec.name, about: spec.about, credit: spec.credit, airports: spec.airports, real: true,
  create: data => createRealWorld(spec, data!),
});

export const PLACES: Place[] = [
  real(vienna),
  real(styria),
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
