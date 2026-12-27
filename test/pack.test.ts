import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack } from '../src/pack';
import type { Face } from '../src/world';

test('moving faces arrive at the threads as they were sent', () => {
  const faces: Face[] = [
    { c: '#ff0000', p: [[300000.25, 1, -2], [1, 2, 3], [4, 5, 6]] },
    { c: '#00ff00', bias: 0, near: 900, shadow: true, unlit: true, glow: true, flood: true, p: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] },
    { c: '#ff0000', bias: 0.007, p: [[7, 8, 9], [1, 2, 3], [4, 5, 6]] },
  ];
  assert.deepEqual(unpack(structuredClone(pack(faces))), faces);
});
