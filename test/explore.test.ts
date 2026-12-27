import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../src/explore';
import { LABELS } from '../src/labels';
import { world } from './austria';

test('flying close by a summit collects it once', () => {
  const peak = LABELS.find(l => l.name === 'Großglockner')!, seen = new Set<string>();
  assert.equal(discover(world, peak.x + 3000, 4000, peak.z, seen), undefined);
  assert.equal(discover(world, peak.x, 6000, peak.z, seen), undefined, 'far too high');
  assert.equal(discover(world, peak.x + 300, 4000, peak.z, seen)?.name, 'Großglockner');
  assert.equal(discover(world, peak.x + 300, 4000, peak.z, seen), undefined);
});

test('every sight has its own name', () => {
  assert.equal(new Set(LABELS.map(l => l.name)).size, LABELS.length);
});
