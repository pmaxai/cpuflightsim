#!/usr/bin/env python3
"""Builds data/vienna.bin, the real-terrain map, from open data.

  make_terrain.py HGT_DIR NATURAL_EARTH_DIR OUT.raw

reads places/austria.json (and the regions' town and lake corrections) and writes the whole
area as one raw grid for tools/bake.ts: a JSON line {"i0", "j0", "cols", "rows"}, then
cols x rows heights (int16, south row first), then as many cover bytes (0 land, 1 water,
2 town). Cells are 75 m; cell (i, j) is at i * 75 m east, j * 75 m north of the origin.

HGT_DIR:  the 1 arc second tiles (N47E015.hgt ...) covering the area, from Sonny's LiDAR
          terrain model of Europe (https://sonny.4lima.de, CC BY 4.0).
NATURAL_EARTH_DIR: {rivers_lake_centerlines,rivers_europe,lakes,lakes_europe,
          urban_areas}.geojson, the ne_10m files of Natural Earth without that prefix
          (public domain).
"""
import gzip, heapq, json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).parent))
from geo import project, unproject

CELL, TILE = 75.0, 256
config = json.loads(Path('places/austria.json').read_text())
regions = [json.loads(Path(f'places/{n}.json').read_text()) for n in ('vienna', 'styria', 'west', 'south', 'southtyrol', 'italy', 'rome', 'barcelona', 'berlin')]
(south, west), (north, east) = config['bounds']
LON_MID = config['origin'][1]
hgt_dir, ne_dir, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
# whole tiles that cover the bounds (their edges are curves on the map: walk along them)
lons, lats = np.linspace(west, east, 200), np.linspace(south, north, 200)
ex, ez = project(np.concatenate([lons, lons, np.full(200, west), np.full(200, east)]),
                 np.concatenate([np.full(200, south), np.full(200, north), lats, lats]))
i0 = math.floor(ex.min() / CELL / TILE) * TILE
i1 = math.ceil(ex.max() / CELL / TILE) * TILE
j0 = math.floor(ez.min() / CELL / TILE) * TILE
j1 = math.ceil(ez.max() / CELL / TILE) * TILE
COLS, ROWS = i1 - i0, j1 - j0
print('grid', i0, j0, COLS, 'x', ROWS)

# The tiles: N47E015.hgt are heights; N45E013.wbm, where there is one, says what is water
# (0 land, 1 sea, 2 lake, 3 river), one byte per height.
# They are mapped, not read: together they are larger than the memory. A tile may be coarser (1201
# heights a side instead of 3601).
tiles, water = {}, {}
def mapped(f, kind):
    side = math.isqrt(f.stat().st_size // np.dtype(kind).itemsize)
    return np.memmap(f, kind, 'r', shape=(side, side))
for f in sorted(hgt_dir.glob('N*.hgt')):
    la, lo = int(f.stem[1:3]), int(f.stem[4:7]) * (-1 if f.stem[3] == 'W' else 1)
    tiles[la, lo] = mapped(f, '>i2')
    if f.with_suffix('.wbm').exists():
        water[la, lo] = mapped(f.with_suffix('.wbm'), np.uint8)
print('source tiles', len(tiles), 'with water', sorted(water))

# heights: average of 3 x 3 bilinear samples per cell, a band of rows at a time
height = np.empty((ROWS, COLS), np.float32)
kinds = np.zeros((ROWS, COLS), np.uint8)  # from the water masks, at the middle of the cell
offsets = (-CELL / 3, 0, CELL / 3)
for start in range(0, ROWS, 256):
    ys = (j0 + np.arange(start, min(ROWS, start + 256))) * CELL
    xs = (i0 + np.arange(COLS)) * CELL
    total = np.zeros((len(ys), COLS), np.float32)
    for dz in offsets:
        for dx in offsets:
            lon, lat = unproject((xs + dx)[None, :], (ys + dz)[:, None])
            sample = np.full(lat.shape, np.nan, np.float32)
            la_all, lo_all = np.floor(lat).astype(np.int16), np.floor(lon).astype(np.int16)
            for la in range(int(la_all.min()), int(la_all.max()) + 1):
                for lo in range(int(lo_all.min()), int(lo_all.max()) + 1):
                    t = tiles.get((la, lo))
                    if t is None:
                        continue
                    here = np.nonzero((la_all == la) & (lo_all == lo))
                    last = t.shape[0] - 1
                    row, col = (la + 1 - lat[here]) * last, (lon[here] - lo) * last
                    r, c = np.minimum(row.astype(int), last - 1), np.minimum(col.astype(int), last - 1)
                    v, u = (row - r).astype(np.float32), (col - c).astype(np.float32)
                    def corner(dr, dc):
                        part = t[r + dr, c + dc].astype(np.float32)
                        part[part < -100] = np.nan
                        return part
                    a, b, d, e = corner(0, 0), corner(0, 1), corner(1, 0), corner(1, 1)
                    sample[here] = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v
                    if dx == 0 and dz == 0 and (la, lo) in water:
                        m = water[la, lo]
                        kinds[here[0] + start, here[1]] = m[np.rint(row).astype(int), np.rint(col).astype(int)]
            total += sample
    height[start:start + len(ys)] = total / 9
del tiles, water
missing = np.isnan(height)
print('cells without data', int(missing.sum()))
# the edges of the rectangle may reach past the tiles: repeat the nearest known height
if missing.any():
    for j in range(ROWS):
        known = np.where(~missing[j])[0]
        if len(known):
            height[j] = np.interp(np.arange(COLS), known, height[j, known])
    for j in np.where(np.isnan(height[:, 0]))[0]:
        good = np.where(~np.isnan(height[:, 0]))[0]
        height[j] = height[good[np.argmin(abs(good - j))]]

# Copernicus (everything outside 46..50 north, 9..18 east, where Sonny's model is) is a model of the surface: roofs and
# tree tops are in it. Where the land is flat, take off what is narrower than a few cells (lowest,
# then highest). A band of rows at a time, each with a margin so that the bands join exactly.
def surface_model(lat, lon):
    return (lat < 46) | (lat >= 50) | (lon < 9) | (lon >= 18)
def filtered(a, n, pick):
    out = a.copy()
    for axis in (0, 1):
        source = out.copy()
        for k in range(1, n + 1):
            for shift in (k, -k):
                pick(out, np.roll(source, shift, axis), out=out)
    return out
BAND, EDGE = 1024, 24
before = height[:EDGE].copy()  # the rows below the band, as they were
for start in range(0, ROWS, BAND):
    stop, top = min(ROWS, start + BAND), min(ROWS, start + BAND + EDGE)
    low_edge = max(0, start - EDGE)
    surface = np.concatenate([before[:start - low_edge], height[start:top]])
    before = height[max(0, stop - EDGE):stop].copy()
    smooth = filtered(filtered(surface, 3, np.minimum), 3, np.maximum)
    flat = filtered(smooth, 6, np.maximum) - filtered(smooth, 6, np.minimum) < 30
    part = slice(start - low_edge, stop - low_edge)
    lon, lat = unproject(((i0 + np.arange(COLS)) * CELL)[None, :], ((j0 + np.arange(start, stop)) * CELL)[:, None])
    where = flat[part] & surface_model(lat, lon)
    # land at sea level (the lagoons, the delta) is kept a metre above the water
    flattened = smooth[part]
    height[start:stop][where] = np.where(flattened[where] < 1, np.where(surface[part][where] > -0.5, 1, flattened[where]), flattened[where])
del surface, smooth, flat, lon, lat

def features(name):
    return json.loads((ne_dir / f'{name}.geojson').read_text())['features']
def parts(geometry, kind):
    if geometry is None:
        return []
    c = geometry['coordinates']
    return c if geometry['type'] == 'Multi' + kind else [c] if geometry['type'] == kind else []
def cell(lon, lat):
    x, z = project(lon, lat)
    return float(x) / CELL - i0, float(z) / CELL - j0
def inside(i, j):
    return 0 <= i < COLS and 0 <= j < ROWS

def polygons(names):
    mask = Image.new('1', (COLS, ROWS))
    draw = ImageDraw.Draw(mask)
    for name in names:
        for f in features(name):
            for rings in parts(f['geometry'], 'Polygon'):
                draw.polygon([cell(*p[:2]) for p in rings[0]], fill=1)
                for hole in rings[1:]:
                    draw.polygon([cell(*p[:2]) for p in hole], fill=0)
    return np.array(mask)

cover = np.zeros((ROWS, COLS), np.uint8)
cover[polygons(['urban_areas'])] = 2
lakes = polygons(['lakes', 'lakes_europe'])
level = height.copy()

# Natural Earth rivers are coarse, far too coarse for a gorge. So the river is traced anew:
# the cheapest path from where it enters the map to where it leaves, staying near the
# Natural Earth line, where every metre above the low ground there costs extra.
small = np.minimum.reduceat(np.minimum.reduceat(height, range(0, ROWS, 8), axis=0), range(0, COLS, 8), axis=1)
rivers = Image.new('1', (COLS, ROWS))

def trace(points, corridor):
    """points: the river's line in cells, inside the map. Returns the traced cells."""
    # only the part of the map around this stretch is looked at
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    left, bottom = max(0, int(min(xs)) - 2 * corridor), max(0, int(min(ys)) - 2 * corridor)
    right, top = min(COLS, int(max(xs)) + 2 * corridor + 1), min(ROWS, int(max(ys)) + 2 * corridor + 1)
    mask = Image.new('1', (right - left, top - bottom))
    ImageDraw.Draw(mask).line([(x - left, y - bottom) for x, y in points], fill=1, width=2 * corridor, joint='curve')
    allowed = np.array(mask)
    def open_at(i, j):
        return left <= i < right and bottom <= j < top and allowed[j - bottom, i - left]
    def lowest(x, y):
        i0, j0 = max(0, int(x) - corridor), max(0, int(y) - corridor)
        window = height[j0:int(y) + corridor + 1, i0:int(x) + corridor + 1]
        # only cells of the corridor itself, or the end would be cut off from the rest
        rows, cols = window.shape
        window = np.where(allowed[j0 - bottom:j0 - bottom + rows, i0 - left:i0 - left + cols], window, np.inf)
        j, i = np.unravel_index(np.argmin(window), window.shape)
        return i0 + i, j0 + j
    start, goal = lowest(*points[0]), lowest(*points[-1])
    # the valley floor around each cell, to measure heights against
    r = corridor
    floor = {}
    def base(i, j):
        key = (i // 8, j // 8)
        if key not in floor:
            k = r // 8 + 1
            floor[key] = small[max(0, key[1] - k):key[1] + k + 1, max(0, key[0] - k):key[0] + k + 1].min()
        return floor[key]
    best, back, queue = {start: 0.0}, {}, [(0.0, start)]
    while queue:
        cost, (i, j) = heapq.heappop(queue)
        if (i, j) == goal:
            break
        if cost > best[i, j]:
            continue
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            n = (i + di, j + dj)
            if not open_at(*n):
                continue
            above = max(0.0, float(height[n[1], n[0]] - base(*n)) - 4)
            total_cost = cost + math.hypot(di, dj) * (1 + 0.5 * above + 0.02 * above ** 2)
            if total_cost < best.get(n, math.inf):
                best[n], back[n] = total_cost, (i, j)
                heapq.heappush(queue, (total_cost, n))
    if goal not in best:
        raise SystemExit(f'no way for the river from {start} to {goal}')
    path = [goal]
    while path[-1] != start and path[-1] in back:
        path.append(back[path[-1]])
    return path

for name in ('rivers_lake_centerlines', 'rivers_europe'):
    for f in features(name):
        big = (f['properties'].get('name') or '') in ('Danube', 'Donau')
        for line in parts(f['geometry'], 'LineString'):
            points = [cell(*p[:2]) for p in line]
            dense = []
            for (ax, ay), (bx, by) in zip(points, points[1:]):
                n = max(1, int(math.hypot(bx - ax, by - ay) / 4))
                dense += [(ax + (bx - ax) * k / n, ay + (by - ay) * k / n) for k in range(n)]
            dense.append(points[-1])
            run = []
            for p in dense + [(-1, -1)]:
                if inside(int(p[0]), int(p[1])):
                    run.append(p)
                    continue
                if len(run) > 8:
                    path = trace(run, 40 if big else 20)
                    ImageDraw.Draw(rivers).line(path, fill=1, width=3 if big else 1, joint='curve')
                run = []

cover[np.array(rivers)] = 1
del rivers
print('rivers traced', flush=True)

# towns the world-wide data is too coarse for, given in the place file

for lat, lon, radius in (b for r in regions for b in r.get('builtup', [])):
    x, y = (int(v) for v in cell(lon, lat))
    n = int(radius / CELL) + 4
    gy, gx = np.mgrid[y - n:y + n, x - n:x + n]
    d = np.hypot(gx - x, gy - y) * CELL + 180 * np.sin(np.arctan2(gy - y, gx - x) * 5 + lat * 1000)
    part = cover[y - n:y + n, x - n:x + n]
    part[(d < radius) & (part == 0)] = 2

# nobody builds up a mountainside (a band of rows at a time)
for start in range(0, ROWS, BAND):
    stop = min(ROWS, start + BAND)
    low_edge = max(0, start - 1)
    gz, gx = np.gradient(height[low_edge:min(ROWS, stop + 1)], CELL)
    steep = (np.hypot(gx, gz) > 0.22)[start - low_edge:stop - low_edge]
    band = cover[start:stop]
    band[(band == 2) & steep] = 0
del gz, gx, steep

# lakes it lacks: in the laser data a lake is perfectly flat, so flood outwards from a point in it
for lat, lon in (p for r in regions for p in r.get('lakes', [])):
    x, y = (int(round(v)) for v in cell(lon, lat))
    surface_at = height[y, x]
    seen, queue = {(x, y)}, [(x, y)]
    while queue:
        i, j = queue.pop()
        for n in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
            if n not in seen and inside(*n) and abs(height[n[1], n[0]] - surface_at) < 0.6:
                seen.add(n)
                queue.append(n)
    print('lake at', lat, lon, f'{len(seen) * CELL ** 2 / 1e6:.1f} km2')
    for i, j in seen:
        cover[j, i] = 1

# sea and, where the water masks reach, lakes and rivers
cover[(kinds == 2) | (kinds == 3)] = 1
height[kinds == 1] = 0
level[kinds == 1] = 0
# small islands (Barbana) are narrower than the smoothing: keep what the mask calls land out of the water
for start in range(0, ROWS, BAND):
    stop = min(ROWS, start + BAND)
    lon, lat = unproject(((i0 + np.arange(COLS)) * CELL)[None, :], ((j0 + np.arange(start, stop)) * CELL)[:, None])
    low_land = surface_model(lat, lon) & (kinds[start:stop] == 0) & (level[start:stop] < 1) & (level[start:stop] > -1)
    level[start:stop][low_land] = 1
    height[start:stop][low_land] = 1
del lon, lat

# water lies flat: at the lowest of the ground around
print('lakes done', flush=True)
wet_rows, wet_cols = np.nonzero(cover == 1)
low = height[wet_rows, wet_cols]
for a in range(-2, 3):
    for b in range(-2, 3):
        np.minimum(low, height[np.clip(wet_rows + a, 0, ROWS - 1), np.clip(wet_cols + b, 0, COLS - 1)], out=low)
level[wet_rows, wet_cols] = low
del wet_rows, wet_cols, low
if lakes.any():
    cover[lakes] = 1
    # each lake at its own level: they differ by hundreds of metres
    todo = set(zip(*np.nonzero(lakes)))
    while todo:
        first = todo.pop()
        part, queue = [first], [first]
        while queue:
            j, i = queue.pop()
            for n in ((j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)):
                if n in todo:
                    todo.remove(n)
                    part.append(n)
                    queue.append(n)
        rows, columns = np.array(part).T
        level[rows, columns] = np.minimum(level[rows, columns], np.percentile(height[rows, columns], 20))

cover[kinds == 1] = 10  # the sea: tools/bake.ts keeps it, whatever the map says about the ground
del height, kinds
h = np.round(level).astype('<i2')
with out.open('wb') as f:
    f.write((json.dumps({'i0': i0, 'j0': j0, 'cols': COLS, 'rows': ROWS}) + '\n').encode())
    f.write(h.tobytes())
    f.write(cover.tobytes())
print(f'heights {h.min()}..{h.max()} m, water {np.mean(cover == 1):.1%}, town {np.mean(cover == 2):.1%}')

# a preview picture, north up (of every third cell: the whole map is large)
level, cover = level[::3, ::3], cover[::3, ::3]
shade = np.clip(0.8 + np.gradient(level, axis=1) / 180, 0.4, 1.2)
rgb = np.zeros((*level.shape, 3), np.uint8)
for limit, colour in ((-1e9, (110, 150, 80)), (500, (70, 115, 60)), (1800, (135, 125, 110)), (2100, (235, 238, 242))):
    rgb[level > limit] = colour
rgb[cover == 2] = (170, 150, 140)
rgb[(cover == 1) | (cover == 10)] = (50, 110, 170)
Image.fromarray(np.clip(rgb * shade[..., None], 0, 255).astype(np.uint8)[::-1]).save('/tmp/austria.png')
