/** Test scene for the software renderer: a lit heightmap with haze, flown over on a fixed path. */
export interface Scene { size: number; cell: number; height: Float32Array; color: Uint8Array }

const hash = (x: number, z: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), tx = smooth(x - ix), tz = smooth(z - iz);
  const a = hash(ix, iz) + (hash(ix + 1, iz) - hash(ix, iz)) * tx;
  const b = hash(ix, iz + 1) + (hash(ix + 1, iz + 1) - hash(ix, iz + 1)) * tx;
  return a + (b - a) * tz;
}

export function createScene(): Scene {
  const size = 512, cell = 60;
  const height = new Float32Array(size * size), color = new Uint8Array(size * size * 2 * 3);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const n = noise(i / 48, j / 48) * 0.65 + noise(i / 16, j / 16) * 0.25 + noise(i / 5, j / 5) * 0.1;
      height[j * size + i] = Math.max(0, n - 0.42) * 1600;
    }
  const at = (i: number, j: number) => height[(j % size) * size + (i % size)];
  const sun = [-0.5, 0.75, -0.43];
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++)
      for (let t = 0; t < 2; t++) {
        const h00 = at(i, j), h10 = at(i + 1, j), h01 = at(i, j + 1), h11 = at(i + 1, j + 1);
        const dx = t ? h11 - h01 : h10 - h00, dz = t ? h11 - h10 : h01 - h00, h = (h00 + h11) / 2;
        const light = 0.45 + 0.65 * Math.max(0, (-dx * sun[0] + cell * sun[1] - dz * sun[2]) / Math.hypot(dx, cell, dz));
        const base = h < 1 ? [52, 110, 168] : h > 520 ? [236, 240, 244] : h > 330 ? [128, 116, 100] : hash(i >> 2, j >> 2) > 0.7 ? [150, 150, 78] : [82, 138, 62];
        const k = (j * size + i) * 6 + t * 3, speckle = 0.93 + hash(i * 2 + t, j) * 0.14;
        for (let c = 0; c < 3; c++) color[k + c] = Math.min(255, base[c] * light * speckle);
      }
  return { size, cell, height, color };
}
