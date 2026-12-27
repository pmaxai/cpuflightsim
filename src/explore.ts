/*
 * Exploring: flying close by a summit or a sight collects it. What has been visited is kept in the browser.
 */
import { LABELS, type Label } from './labels';
import type { World } from './world';

const KEY = 'cpuflightsim.seen';
const CLOSE = 800, ABOVE = 700; // m: beside it and above it at most

export const visited = new Set<string>(load());
function load(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(n => LABELS.some(l => l.name === n)) : [];
  } catch {
    return [];
  }
}

/** The height of what there is to see. */
const top = (world: World, l: Label) => l.summit ?? Math.max(0, world.heightAt(l.x, l.z)) + l.height!;

/** What has just been reached for the first time, if anything. */
export function discover(world: World, x: number, y: number, z: number, seen: Set<string> = visited): Label | undefined {
  for (const l of LABELS) {
    if (seen.has(l.name) || Math.abs(l.x - x) > CLOSE || Math.abs(l.z - z) > CLOSE || Math.hypot(l.x - x, l.z - z) > CLOSE) continue;
    if (y > top(world, l) + ABOVE) continue;
    seen.add(l.name);
    try {
      localStorage.setItem(KEY, JSON.stringify([...seen]));
    } catch { /* then it counts until the page is left */ }
    return l;
  }
}

export const visitedText = (): string => `${visited.size} of ${LABELS.length} summits and sights visited`;
