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


