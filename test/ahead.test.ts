import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAhead } from '../src/ahead';

test('the picture shown is the one begun before, of the same flight and screen', () => {
  const ahead = createAhead<number>(), flight = {}, other = {};
  assert.equal(ahead.swap(1, flight, 800, 600), undefined, 'nothing under way yet');
  assert.equal(ahead.swap(2, flight, 800, 600), 1);
  assert.equal(ahead.swap(3, flight, 800, 600), 2);
  assert.equal(ahead.swap(4, other, 800, 600), undefined, 'another flight');
  assert.equal(ahead.swap(5, other, 640, 600), undefined, 'another size of window');
  assert.equal(ahead.swap(6, other, 640, 600), 5);
  ahead.clear();
  assert.equal(ahead.swap(7, other, 640, 600), undefined, 'after a pause');
});
