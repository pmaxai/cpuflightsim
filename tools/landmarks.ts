/*
 * Buildings one can recognise from the air, put together from flat faces. Sizes: `w` is half the
 * width of the main body, `h` the height of its highest point.
 */
import type { Box, Face, Vec3 } from '../src/world';

export interface Built { faces: Face[]; boxes: Box[] }

/** Faces in the building's own coordinates (x east, y above the ground, z north), turned by `turn`. */
function maker(x: number, y: number, z: number, turn: number, out: Built) {
  const c = Math.cos(turn), s = Math.sin(turn);
  const to = ([u, v, w]: Vec3): Vec3 => [x + u * c + w * s, y + v, z - u * s + w * c];
  const face = (colour: string, ...p: Vec3[]) => out.faces.push({ c: colour, p: p.map(to) });
  /** Walls and, if a colour is given, a flat roof. */
  const block = (cx: number, cz: number, hw: number, hd: number, from: number, up: number, wall: string, roof?: string) => {
    const corner: [number, number][] = [[cx - hw, cz - hd], [cx + hw, cz - hd], [cx + hw, cz + hd], [cx - hw, cz + hd]];
    corner.forEach(([ax, az], i) => {
      const [bx, bz] = corner[(i + 1) % 4];
      face(wall, [ax, from, az], [bx, from, bz], [bx, up, bz], [ax, up, az]);
    });
    if (roof) face(roof, ...corner.map(([a, b]): Vec3 => [a, up, b]));
  };
  /** A pitched roof along z, with its two gables. */
  const gable = (cx: number, cz: number, hw: number, hd: number, eaves: number, ridge: number, roof: string, wall: string) => {
    for (const side of [-1, 1])
      face(roof, [cx + side * hw, eaves, cz - hd], [cx + side * hw, eaves, cz + hd], [cx, ridge, cz + hd], [cx, ridge, cz - hd]);
    for (const end of [-hd, hd]) face(wall, [cx - hw, eaves, cz + end], [cx + hw, eaves, cz + end], [cx, ridge, cz + end]);
  };
  /** A round body or cone between two heights, with so many sides. */
  const round = (cx: number, cz: number, low: number, high: number, r0: number, r1: number, colour: string, sides = 6) => {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
      const at = (angle: number, r: number, v: number): Vec3 => [cx + Math.cos(angle) * r, v, cz + Math.sin(angle) * r];
      if (r1 === 0) face(colour, at(a, r0, low), at(b, r0, low), [cx, high, cz]);
      else face(colour, at(a, r0, low), at(b, r0, low), at(b, r1, high), at(a, r1, high));
    }
  };
  return { face, block, gable, round };
}

const STONE = '#cfc6b2', PLASTER = '#e9e2cf', TILE_ROOF = '#9a4f38', COPPER = '#5f8f7a', SLATE = '#4d5560';

export function landmark(style: string, x: number, z: number, w: number, h: number, y: number, seed: number, out: Built): void {
  // churches traditionally face east
  const turn = style === 'church' || style === 'village' || style === 'abbey' ? Math.PI / 2 : (seed % 4) * (Math.PI / 7);
  const m = maker(x, y, z, turn, out), first = out.faces.length;
  const solid = (half: number, high: number) => out.boxes.push({ x, z, w: half, h: y + high });

  if (style === 'village') { // a parish church: nave, tower with a pointed or onion spire
    const roof = seed % 3 ? TILE_ROOF : SLATE, spire = seed % 2 ? COPPER : roof, wall = seed % 5 ? PLASTER : '#e8d9a8';
    m.block(0, -6, 7, 13, -2, 11, wall);
    m.gable(0, -6, 7.6, 13, 11, 19, roof, wall);
    m.block(0, 11, 4, 4, -2, h * 0.62, wall);
    if (seed % 2) { // an onion
      m.round(0, 11, h * 0.62, h * 0.7, 4.4, 5, spire);
      m.round(0, 11, h * 0.7, h * 0.8, 5, 1.2, spire);
      m.round(0, 11, h * 0.8, h, 1.2, 0, spire);
    } else m.round(0, 11, h * 0.62, h, 5, 0, spire, 4);
    solid(9, h * 0.62);
  } else if (style === 'church') { // a cathedral: long nave under a steep roof, a great tower
    m.block(0, -w, w, w * 2.6, -2, h * 0.24, STONE);
    m.gable(0, -w, w * 1.08, w * 2.6, h * 0.24, h * 0.46, seed % 2 ? TILE_ROOF : SLATE, STONE);
    m.block(0, w * 1.9, w * 0.55, w * 0.55, -2, h * 0.6, STONE);
    m.round(0, w * 1.9, h * 0.6, h, w * 0.7, 0, SLATE, 8);
    for (const side of [-1, 1]) {
      m.block(side * w * 0.6, -w * 3.4, w * 0.3, w * 0.3, -2, h * 0.34, STONE);
      m.round(side * w * 0.6, -w * 3.4, h * 0.34, h * 0.48, w * 0.42, 0, COPPER);
    }
    solid(w * 1.3, h * 0.46);
  } else if (style === 'abbey') { // a great monastery: ranges round a yard, two onion towers
    for (const [cx, cz, hw, hd] of [[-w, 0, w * 0.22, w * 1.5], [w, 0, w * 0.22, w * 1.5], [0, -w * 1.5, w * 1.2, w * 0.22]]) {
      m.block(cx, cz, hw, hd, -3, h * 0.42, '#efd9a0');
      if (hd > hw) m.gable(cx, cz, hw * 1.1, hd, h * 0.42, h * 0.54, TILE_ROOF, '#efd9a0');
      else m.block(cx, cz, hw * 1.05, hd * 1.1, h * 0.42, h * 0.5, TILE_ROOF, TILE_ROOF);
    }
    m.block(0, w * 0.4, w * 0.35, w * 0.9, -3, h * 0.55, PLASTER);
    m.gable(0, w * 0.4, w * 0.38, w * 0.9, h * 0.55, h * 0.68, TILE_ROOF, PLASTER);
    for (const side of [-1, 1]) {
      m.block(side * w * 0.42, w * 1.5, w * 0.16, w * 0.16, -3, h * 0.72, PLASTER);
      m.round(side * w * 0.42, w * 1.5, h * 0.72, h * 0.84, w * 0.2, w * 0.24, COPPER);
      m.round(side * w * 0.42, w * 1.5, h * 0.84, h, w * 0.24, 0, COPPER);
    }
    solid(w * 1.3, h * 0.55);
  } else if (style === 'campanile') { // an Italian bell tower: a brick shaft, the bells, a pointed roof
    m.block(0, 0, w, w, -3, h * 0.62, '#b4634a');
    m.block(0, 0, w * 1.08, w * 1.08, h * 0.62, h * 0.74, '#e9e2d2');
    m.block(0, 0, w * 0.9, w * 0.9, h * 0.74, h * 0.8, '#b4634a');
    m.round(0, 0, h * 0.8, h, w * 1.2, 0, '#6f9c86', 4);
    solid(w, h * 0.8);
  } else if (style === 'domes') { // a church under domes: a great one and smaller ones round it
    m.block(0, 0, w, w, -3, h * 0.45, '#e8e1d0', '#8f969c');
    const dome = (cx: number, cz: number, r: number, foot: number) => {
      m.round(cx, cz, foot, foot + r * 0.5, r, r, '#e8e1d0', 10);
      m.round(cx, cz, foot + r * 0.5, foot + r * 1.05, r, r * 0.78, '#8fa3a6', 10);
      m.round(cx, cz, foot + r * 1.05, foot + r * 1.5, r * 0.78, 0, '#8fa3a6', 10);
    };
    dome(0, 0, h * 0.34 > w * 0.75 ? w * 0.75 : h * 0.34, h * 0.45);
    for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dome(a * w * 0.72, b * w * 0.72, w * 0.28, h * 0.45);
    solid(w, h * 0.6);
  } else if (style === 'colosseum') { // an oval ring of arches round a floor, part of its crown broken away
    const floor = '#c9b48d', stone = '#d8c6a0', arch = '#6d5a44', n = 32;
    const at = (i: number, r: number, y: number): Vec3 => [Math.cos((i / n) * Math.PI * 2) * w * r, y, Math.sin((i / n) * Math.PI * 2) * w * r * 0.83];
    for (let i = 0; i < n; i++) {
      const top = h * (i > 3 && i < 15 ? 0.68 : 1);
      m.face(floor, at(i, 0.55, 2), at(i + 1, 0.55, 2), [0, 2, 0]);
      m.face(floor, at(i, 0.55, 2), at(i, 0.74, h * 0.55), at(i + 1, 0.74, h * 0.55), at(i + 1, 0.55, 2));
      m.face(stone, at(i, 0.74, h * 0.55), at(i, 1, top), at(i + 1, 1, top), at(i + 1, 0.74, h * 0.55));
      m.face(stone, at(i, 1, -3), at(i + 1, 1, -3), at(i + 1, 1, top), at(i, 1, top));
      for (let row = 0; row < 3; row++) {
        const low = 2 + row * h * 0.23;
        if (low + h * 0.16 < top) m.face(arch, at(i + 0.2, 1.006, low), at(i + 0.8, 1.006, low), at(i + 0.8, 1.006, low + h * 0.16), at(i + 0.2, 1.006, low + h * 0.16));
      }
    }
    solid(w * 0.6, h * 0.5);
  } else if (style === 'stpeters') { // the great dome over a long nave, and the two arms of the colonnade round the square
    const stone = '#e8dfcb', lead = '#8c9ca3';
    m.block(0, 0, w, w * 0.8, -3, h * 0.34, stone, lead);
    m.block(w * 1.3, 0, w * 1.1, w * 0.55, -3, h * 0.34, stone, lead);
    m.round(0, 0, h * 0.34, h * 0.55, w * 0.56, w * 0.56, stone, 16);
    m.round(0, 0, h * 0.55, h * 0.68, w * 0.56, w * 0.48, lead, 16);
    m.round(0, 0, h * 0.68, h * 0.8, w * 0.48, w * 0.14, lead, 16);
    m.round(0, 0, h * 0.8, h * 0.9, w * 0.1, w * 0.1, stone, 8);
    m.round(0, 0, h * 0.9, h, w * 0.1, 0, lead, 8);
    for (const side of [-1, 1])
      for (let i = 0; i <= 14; i++) {
        const a = 0.35 + (i / 14) * 2.45, x2 = w * 3.9 - Math.cos(a) * w * 1.7, z2 = side * Math.sin(a) * w * 1.9;
        m.block(x2, z2, w * 0.14, w * 0.14, -3, 18, stone);
      }
    solid(w * 1.2, h * 0.5);
  } else if (style === 'rotunda') { // a round stone building under a low dome (the Pantheon, Sant'Angelo)
    const stone = '#c9a982';
    m.round(0, 0, -3, h * 0.65, w, w, stone, 20);
    m.round(0, 0, h * 0.65, h * 0.72, w * 1.04, w * 1.04, '#e4d6bb', 20);
    m.round(0, 0, h * 0.72, h * 0.9, w * 0.85, w * 0.55, '#9a9690', 20);
    m.round(0, 0, h * 0.9, h, w * 0.55, 0, '#9a9690', 20);
    solid(w * 0.8, h * 0.7);
  } else if (style === 'monument') { // the white terraces and colonnade of the Vittoriano
    const white = '#f4f1e8';
    for (let step = 0; step < 3; step++) m.block(0, step * w * 0.12, w * (1 - step * 0.08), w * (0.5 - step * 0.12), -3, h * (0.14 + step * 0.13), white);
    for (let i = -5; i <= 5; i++) m.block(i * w * 0.14, w * 0.3, w * 0.028, w * 0.04, h * 0.4, h * 0.72, white);
    m.block(0, w * 0.3, w * 0.76, w * 0.09, h * 0.72, h * 0.82, white);
    for (const side of [-1, 1]) {
      m.block(side * w * 0.88, w * 0.3, w * 0.14, w * 0.14, h * 0.4, h * 0.84, white);
      m.round(side * w * 0.88, w * 0.3, h * 0.84, h, w * 0.1, 0, '#5d7f6c', 6);
    }
    solid(w, h * 0.6);
  } else if (style === 'cupola') { // Florence: a red eight-sided dome, the nave before it, the belfry beside
    const marble = '#e9e6dc', tile = '#b5533a';
    m.block(0, 0, w, w, -3, h * 0.38, marble, tile);
    m.block(w * 2, 0, w * 1.6, w * 0.7, -3, h * 0.4, marble, tile);
    m.round(0, 0, h * 0.38, h * 0.52, w * 1.05, w * 1.05, marble, 8);
    m.round(0, 0, h * 0.52, h * 0.72, w * 1.05, w * 0.8, tile, 8);
    m.round(0, 0, h * 0.72, h * 0.86, w * 0.8, w * 0.22, tile, 8);
    m.round(0, 0, h * 0.86, h * 0.94, w * 0.18, w * 0.18, marble, 8);
    m.round(0, 0, h * 0.94, h, w * 0.18, 0, marble, 8);
    m.block(w * 3.3, w, w * 0.28, w * 0.28, -3, h * 0.74, marble, tile);
    solid(w * 1.1, h * 0.6);
  } else if (style === 'leaning') { // the tower of Pisa: storeys of arcades, each a little further over
    for (let s = 0; s < 8; s++) {
      const low = (h * s) / 8, lean = (s / 8) * 4;
      m.round(lean, 0, low - (s ? 0 : 3), low + h / 8 - 1.5, w, w, '#efece2', 12);
      m.round(lean, 0, low + h / 8 - 1.5, low + h / 8, w * 1.15, w * 1.15, '#b9b4a6', 12);
    }
    solid(w, h);
  } else if (style === 'sagrada') { // the Sagrada Familia: a long nave, bundles of tapering spires, the tall one in the middle
    const stone = '#c8a87e', dark = '#a98c68';
    m.block(0, 0, w * 0.55, w * 1.5, -3, h * 0.27, stone);
    m.gable(0, 0, w * 0.6, w * 1.5, h * 0.27, h * 0.36, dark, stone);
    m.block(0, w * 0.2, w, w * 0.45, -3, h * 0.27, stone, dark);
    const spire = (cx: number, cz: number, r: number, top: number) => {
      m.round(cx, cz, -3, top * 0.6, r, r * 0.85, stone, 8);
      m.round(cx, cz, top * 0.6, top * 0.94, r * 0.85, r * 0.3, dark, 8);
      m.round(cx, cz, top * 0.94, top, r * 0.5, 0, '#c96a3a', 6);
    };
    for (const [cz, top] of [[-w * 1.5, 0.62], [w * 1.5, 0.58]])
      for (const i of [-3, -1, 1, 3]) spire(i * w * 0.17, cz, w * 0.085, h * (top - (Math.abs(i) === 3 ? 0.07 : 0)));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) spire(a * w * 0.24, w * 0.2 + b * w * 0.24, w * 0.13, h * 0.78);
    spire(0, w * 0.95, w * 0.14, h * 0.8);
    m.round(0, w * 0.2, h * 0.27, h * 0.9, w * 0.24, w * 0.1, '#e8dcc2', 10);
    m.block(0, w * 0.2, w * 0.03, w * 0.03, h * 0.9, h, '#f4f4ee');
    m.block(0, w * 0.2, w * 0.11, w * 0.03, h * 0.94, h * 0.965, '#f4f4ee');
    solid(w, h * 0.6);
  } else if (style === 'bullet') { // the Torre Glories: a rounded shaft of coloured glass
    const profile = [[0, 0.9], [0.25, 1], [0.55, 1], [0.75, 0.88], [0.9, 0.6], [1, 0]];
    const tone = ['#8c4a52', '#9a5560', '#6c6a92', '#5a77a8', '#8aa6c8'];
    for (let i = 0; i + 1 < profile.length; i++)
      m.round(0, 0, i ? h * profile[i][0] : -3, h * profile[i + 1][0], w * profile[i][1], w * profile[i + 1][1], tone[i], 14);
    solid(w, h * 0.9);
  } else if (style === 'sail') { // the hotel on the beach, shaped like a sail
    const glass = '#9fbfda', rim = '#e8eef2';
    for (let i = 0; i < 6; i++) {
      const low = i / 6, high = (i + 1) / 6, deep = (t: number) => w * (1.6 - 1.45 * t * t);
      for (const side of [-1, 1])
        m.face(glass, [side * w * 0.3, h * low, -w * 0.6], [side * w * 0.3, h * low, deep(low) - w * 0.6], [side * w * 0.3, h * high, deep(high) - w * 0.6], [side * w * 0.3, h * high, -w * 0.6]);
      m.face(rim, [-w * 0.3, h * low, deep(low) - w * 0.6], [w * 0.3, h * low, deep(low) - w * 0.6], [w * 0.3, h * high, deep(high) - w * 0.6], [-w * 0.3, h * high, deep(high) - w * 0.6]);
      m.face('#6f8ba6', [-w * 0.3, h * low, -w * 0.6], [w * 0.3, h * low, -w * 0.6], [w * 0.3, h * high, -w * 0.6], [-w * 0.3, h * high, -w * 0.6]);
    }
    solid(w * 0.7, h);
  } else if (style === 'stadium') { // a bowl of stands round a green pitch
    const n = 28;
    const at = (i: number, r: number, v: number): Vec3 => [Math.cos((i / n) * Math.PI * 2) * w * r, v, Math.sin((i / n) * Math.PI * 2) * w * r * 0.82];
    for (let i = 0; i < n; i++) {
      m.face('#4f8a3c', at(i, 0.55, 1.5), at(i + 1, 0.55, 1.5), [0, 1.5, 0]);
      m.face(i % 7 < 4 ? '#8c2f45' : '#2f4f8c', at(i, 0.55, 1.5), at(i, 1, h), at(i + 1, 1, h), at(i + 1, 0.55, 1.5));
      m.face('#c9c6bd', at(i, 1.06, -3), at(i + 1, 1.06, -3), at(i + 1, 1, h), at(i, 1, h));
    }
    solid(w * 0.8, h * 0.6);
  } else if (style === 'fernsehturm') { // the Berlin television tower: a slim shaft, the silver ball, the red and white mast
    m.round(0, 0, -3, h * 0.55, w, w * 0.45, '#c9c9c4', 10);
    const r = w * 1.7, mid = h * 0.59;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i / 6) * Math.PI, b = -Math.PI / 2 + ((i + 1) / 6) * Math.PI;
      m.round(0, 0, mid + r * Math.sin(a), mid + r * Math.sin(b), r * Math.cos(a), r * Math.cos(b), i === 2 || i === 3 ? '#5d6670' : '#b9c2ca', 14);
    }
    m.round(0, 0, mid + r, h * 0.69, w * 0.45, w * 0.35, '#c9c9c4', 8);
    for (let i = 0; i < 7; i++) {
      const low = h * (0.69 + i * 0.0443), thin = w * 0.22 * (1 - i / 9);
      m.round(0, 0, low, low + h * 0.0443, thin, thin * 0.88, i % 2 ? '#e8e8e4' : '#c4362c', 6);
    }
    solid(w, h * 0.66);
  } else if (style === 'gate') { // the Brandenburg Gate: columns, the beam over them and the chariot
    const stone = '#d8cba8';
    for (let i = 0; i < 6; i++) for (const d of [-w * 0.14, w * 0.14]) m.round((i / 5) * 2 * w - w, d, -2, h * 0.6, w * 0.06, w * 0.05, stone, 6);
    m.block(0, 0, w * 1.1, w * 0.22, h * 0.6, h * 0.76, stone, '#b9ad8e');
    m.block(0, 0, w * 0.35, w * 0.18, h * 0.76, h * 0.86, stone, '#b9ad8e');
    m.block(0, 0, w * 0.16, w * 0.1, h * 0.86, h, COPPER, COPPER);
    solid(w, h * 0.76);
  } else if (style === 'reichstag') { // the Reichstag: a heavy block, four corner towers, the glass dome
    const stone = '#bdb39c';
    m.block(0, 0, w, w * 0.65, -3, h * 0.5, stone, '#8d877a');
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.block(a * w * 0.84, b * w * 0.5, w * 0.17, w * 0.17, h * 0.5, h * 0.68, stone, '#8d877a');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI / 2, b = ((i + 1) / 4) * Math.PI / 2, r = w * 0.34, rise = h * 0.5;
      m.round(0, 0, h * 0.5 + rise * Math.sin(a), h * 0.5 + rise * Math.sin(b), r * Math.cos(a), i === 3 ? 0 : r * Math.cos(b), i % 2 ? '#a9c9dc' : '#c3dbe8', 14);
    }
    solid(w * 0.65, h * 0.68);
  } else if (style === 'column') { // a victory column with its gilded figure
    m.round(0, 0, -3, h * 0.12, w * 3, w * 3, '#9c6a58', 10);
    m.round(0, 0, h * 0.12, h * 0.85, w, w * 0.75, '#cdbd94', 10);
    m.round(0, 0, h * 0.85, h * 0.89, w * 1.5, w * 1.5, '#cdbd94', 10);
    m.round(0, 0, h * 0.89, h, w * 0.9, 0, '#e8b93a', 6);
    solid(w, h * 0.85);
  } else if (style === 'castle') {
    const wall = h * 0.55, stone = '#e6e0d2';
    m.block(0, 0, w, w * 0.6, -6, wall, stone);
    m.gable(0, 0, w * 0.55, w * 0.6, wall, wall + h * 0.18, TILE_ROOF, stone);
    m.block(w * 0.1, 0, w * 0.22, w * 0.22, wall, h * 0.9, stone);
    m.round(w * 0.1, 0, h * 0.9, h * 1.2, w * 0.3, 0, TILE_ROOF, 4);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      m.round(a * w, b * w * 0.6, -6, wall * 1.25, w * 0.14, w * 0.14, stone, 8);
      m.round(a * w, b * w * 0.6, wall * 1.25, wall * 1.75, w * 0.19, 0, TILE_ROOF, 8);
    }
    solid(w, wall);
  } else if (style === 'tower') { // a television or look-out tower
    m.round(0, 0, -2, h * 0.72, w * 0.8, w * 0.45, '#d8d8d4', 8);
    m.round(0, 0, h * 0.62, h * 0.66, w * 0.9, w * 1.9, '#b9bec4', 10);
    m.round(0, 0, h * 0.66, h * 0.72, w * 1.9, w * 1.9, '#4a6076', 10);
    m.round(0, 0, h * 0.72, h * 0.76, w * 1.9, w * 0.5, '#b9bec4', 10);
    m.round(0, 0, h * 0.76, h * 0.88, w * 0.35, w * 0.3, '#c0392b');
    m.round(0, 0, h * 0.88, h, w * 0.18, w * 0.1, '#eeeeee');
    solid(w, h);
  } else if (style === 'glass') { // a high-rise of glass, in two steps
    m.block(0, 0, w, w * 0.7, -2, h * 0.82, '#6f879d', '#a9bfd3');
    m.block(-w * 0.25, 0, w * 0.6, w * 0.45, h * 0.82, h, '#88a2ba', '#a9bfd3');
    for (let level = 1; level < 6; level++) m.block(0, 0, w * 1.02, w * 0.72, h * 0.82 * level / 6, h * 0.82 * level / 6 + 2, '#415468');
    solid(w, h);
  } else if (style === 'wheel') { // the giant wheel of the Prater
    const r = h * 0.47, mid = h - r, iron = '#8e2f25';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, b = ((i + 1) / 24) * Math.PI * 2;
      const at = (angle: number, radius: number): Vec3 => [Math.cos(angle) * radius, mid + Math.sin(angle) * radius, 0];
      m.face(iron, at(a, r), at(b, r), at(b, r - 1.6), at(a, r - 1.6));
      if (i % 2 === 0) {
        m.face(iron, at(a - 0.012, r), at(a + 0.012, r), [0, mid, 0]);
        const [u, v] = at(a, r);
        m.block(u, 0, 2.4, 3, v - 4, v - 0.5, '#c0392b', '#e8e2d0');
      }
    }
    for (const side of [-1, 1]) for (const foot of [-1, 1])
      m.face('#6c6f73', [foot * r * 0.45 - 1.5, 0, side * 6], [foot * r * 0.45 + 1.5, 0, side * 6], [0.6, mid, side], [-0.6, mid, side]);
    solid(6, h);
  } else if (style === 'jump') { // a ski jump: the tower and the long inrun
    m.block(0, -w * 4, w, w, -4, h, '#d9dde2', '#8e2f25');
    m.face('#f4f6f8', [-w * 0.6, h * 0.92, -w * 3], [w * 0.6, h * 0.92, -w * 3], [w * 0.6, h * 0.3, w * 6], [-w * 0.6, h * 0.3, w * 6]);
    for (const at of [0, 4]) m.block(0, w * at, w * 0.2, w * 0.2, -4, h * (0.66 - at * 0.08), '#9aa0a6');
    m.face('#eef1f5', [-w, 1, w * 7], [w, 1, w * 7], [w * 2.2, 1, w * 16], [-w * 2.2, 1, w * 16]);
    solid(w, h);
  } else if (style === 'terminal') { // a large plain block with rows of windows
    m.block(0, 0, w, w * 0.45, -2, h, '#d5d9dd', '#8b929a');
    for (let level = 1; level < 6; level++) m.block(0, 0, w * 1.01, w * 0.46, h * level / 6, h * level / 6 + 4, '#4c5f74');
    solid(w, h);
  } else throw new Error(`unknown landmark style ${style}`);
  // the sights are floodlit at night; parish churches are left in the dark
  if (style !== 'village') for (let n = first; n < out.faces.length; n++) out.faces[n].flood = true;
}
