/*
 * Grids of heights (whole metres) and cover, stored compactly: each height as its difference
 * from the neighbours to the west and south, low bytes first, then high bytes, then cover.
 * The result is gzipped.
 */
export function encodeGrid(height: ArrayLike<number>, cover: ArrayLike<number>, cols: number): Uint8Array {
  const n = height.length, out = new Uint8Array(3 * n);
  for (let k = 0; k < n; k++) {
    const west = k % cols ? height[k - 1] : 0, south = k >= cols ? height[k - cols] : 0;
    const both = k % cols && k >= cols ? height[k - cols - 1] : 0;
    const d = height[k] - west - south + both;
    out[k] = d & 255;
    out[n + k] = (d >> 8) & 255;
    out[2 * n + k] = cover[k];
  }
  return out;
}

export function decodeGrid(bytes: Uint8Array, cols: number): { height: Int16Array; cover: Uint8Array } {
  const n = bytes.length / 3, height = new Int16Array(n), column = new Int32Array(cols);
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const i = k % cols;
    if (!i) sum = 0;
    sum += ((bytes[k] | (bytes[n + k] << 8)) << 16) >> 16; // along the row
    column[i] += sum;                                      // and up the rows
    height[k] = column[i];
  }
  return { height, cover: bytes.slice(2 * n) };
}
