/*
 * Time-lapse for long cruises: the autopilot flies, the clock runs faster. It ends by itself
 * when the autopilot lets go and when the destination comes near.
 */
import type { Airport } from './airports';
import type { State } from './flight';

export const WARP = 8;
/** Metres from the destination at which time runs as usual again (only while flying to it). */
export const SLOW = 15000;

/** Why time cannot run faster now, or undefined if it can. */
export function held(s: State, destination: Airport): string | undefined {
  if (!s.autopilot || !s.airborne || s.crashed) return 'Time-lapse needs the autopilot (Z) in the air';
  if (s.autopilot.mode !== 'hold' && Math.hypot(destination.x - s.x, destination.z - s.z) < SLOW) return `Time-lapse ends near ${destination.name}`;
  return undefined;
}
