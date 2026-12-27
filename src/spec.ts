import type { Field } from './airfield';

/* What is special about one region of the map: places/<region>.json, read by tools/. */
type LatLon = number[];
export interface StandSpec { from: number; to: number; side: number; gap: number; rows: number; roof?: boolean; name: string }
export interface CircuitSpec {
  name: string;
  line: number[][];            // longitude, latitude: a closed loop, starting at the start line
  width: number;               // m
  pit: { from: number; to: number; side: number };
  stands: StandSpec[];
}

export interface AirportSpec {
  code: string; name: string; note: string; width: number;
  short?: boolean;              // not for the jets
  runway?: LatLon[];            // the two thresholds: landing from the first towards the second
  middle?: LatLon; heading?: number; length?: number; // or: centre, direction in degrees, metres
  also?: LatLon[][];            // further runways
  sloped?: boolean;             // follows the land instead of being level
  takeoffReversed?: boolean;    // start at the far end, facing back
  glide?: number;
  field?: Field;                // taxiways, apron and buildings (see src/airfield.ts)
}
export interface PlaceSpec {
  name: string;
  airports: AirportSpec[];
  landmarks: (string | number)[][]; // name, latitude, longitude, half width, height, style
  towns: (string | number)[][];     // name, latitude, longitude
  rings: number[][];                // latitude, longitude, height above ground
  circuit?: CircuitSpec;
  builtup?: number[][]; lakes?: number[][]; // only used by tools/make_terrain.py
}

const STYLES: Record<string, string[]> = {
  church: ['#b9ad95', '#9d927d', '#4a6b5a'], tower: ['#e0ddd2', '#c4c0b4', '#c0392b'], glass: ['#6f879d', '#566b80', '#a9bfd3'],
  red: ['#c0392b', '#96281b', '#e8e2d0'], terminal: ['#c9d1d9', '#a9b2bc', '#56687a'], castle: ['#f2efe6', '#d8d5cc', '#b5482f'],
  hangar: ['#b7bcc2', '#959aa0', '#5d6d7e'], hut: ['#8d5a3b', '#6f452d', '#4a2f20'],
};

