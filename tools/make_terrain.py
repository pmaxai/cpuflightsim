#!/usr/bin/env python3
"""Builds data/vienna.bin, the real-terrain map, from open data.

  make_terrain.py places/ID.json HGT_DIR NATURAL_EARTH_DIR

writes data/ID.bin, centred on the place file's "center".

HGT_DIR:  the 1 arc second tiles (N47E015.hgt ...) covering the map, from Sonny's LiDAR terrain model of
          Europe (https://sonny.4lima.de, CC BY 4.0).
NATURAL_EARTH_DIR: {rivers_lake_centerlines,rivers_europe,lakes,lakes_europe,
          urban_areas}.geojson, the ne_10m files of Natural Earth without that prefix (public domain).

The file is gzip of: 2049 x 2049 heights (metres above sea level, south row first,
each stored as the difference from the plane through its western, southern and
south-western neighbours, all low bytes then all high bytes), then 2049 x 2049
cover bytes (0 land, 1 water, 2 town).
"""
import gzip, heapq, json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SIZE, CELL = 2049, 75.0
place = json.loads(Path(sys.argv[1]).read_text())
LAT0, LON0 = place['center']
M_LAT = 111200.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
HALF = (SIZE - 1) * CELL / 2
hgt_dir, ne_dir = Path(sys.argv[2]), Path(sys.argv[3])

# heights: average of 3 x 3 bilinear samples per cell
xs = np.arange(SIZE) * CELL - HALF
offsets = (-CELL / 3, 0, CELL / 3)
total = np.zeros((SIZE, SIZE))
tiles = {}
corner = lambda x, y: (math.floor(LAT0 + y / M_LAT), math.floor(LON0 + x / M_LON))
(south, west), (north, east) = corner(-HALF - CELL, -HALF - CELL), corner(HALF + CELL, HALF + CELL)
for la in range(south, north + 1):
    for lo in range(west, east + 1):
        t = np.fromfile(hgt_dir / f'{"N" if la >= 0 else "S"}{abs(la):02}{"E" if lo >= 0 else "W"}{abs(lo):03}.hgt', '>i2').reshape(3601, 3601).astype(np.float32)
        t[t < -100] = np.nan
        tiles[la, lo] = t
for dz in offsets:
    for dx in offsets:
        lon = LON0 + (xs + dx) / M_LON
        lat = LAT0 + (xs + dz) / M_LAT
        sample = np.full((SIZE, SIZE), np.nan)
        for (la, lo), t in tiles.items():
            j, i = np.where((lat >= la) & (lat < la + 1))[0], np.where((lon >= lo) & (lon < lo + 1))[0]
            if not len(i) or not len(j):
                continue
            row, col = (la + 1 - lat[j]) * 3600, (lon[i] - lo) * 3600
            r, c = np.minimum(row.astype(int), 3599), np.minimum(col.astype(int), 3599)
            v, u = (row - r)[:, None], (col - c)[None, :]
            a, b = t[np.ix_(r, c)], t[np.ix_(r, c + 1)]
            d, e = t[np.ix_(r + 1, c)], t[np.ix_(r + 1, c + 1)]
            sample[np.ix_(j, i)] = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v
        total += sample
height = total / 9
print('missing samples', int(np.isnan(height).sum()))
height = np.where(np.isnan(height), np.nanmedian(height), height)

def features(name):
    return json.loads((ne_dir / f'{name}.geojson').read_text())['features']
def parts(geometry, kind):
    if geometry is None:
        return []
    c = geometry['coordinates']
    return c if geometry['type'] == 'Multi' + kind else [c] if geometry['type'] == kind else []
def cell(lon, lat):
    return ((lon - LON0) * M_LON + HALF) / CELL, ((lat - LAT0) * M_LAT + HALF) / CELL
def inside(i, j):
    return 0 <= i < SIZE and 0 <= j < SIZE

def polygons(names):
    mask = Image.new('1', (SIZE, SIZE))
    draw = ImageDraw.Draw(mask)
    for name in names:
        for f in features(name):
            for rings in parts(f['geometry'], 'Polygon'):
                draw.polygon([cell(*p[:2]) for p in rings[0]], fill=1)
                for hole in rings[1:]:
                    draw.polygon([cell(*p[:2]) for p in hole], fill=0)
    return np.array(mask)

cover = np.zeros((SIZE, SIZE), np.uint8)
cover[polygons(['urban_areas'])] = 2
lakes = polygons(['lakes', 'lakes_europe'])
level = height.copy()

# Natural Earth rivers are coarse, far too coarse for a gorge. So the river is traced anew:
# the cheapest path from where it enters the map to where it leaves, staying near the
# Natural Earth line, where every metre above the low ground there costs extra.
def trace(points, corridor):
    """points: the river's line in cells, inside the map. Returns the traced cells."""
    mask = Image.new('1', (SIZE, SIZE))
    ImageDraw.Draw(mask).line(points, fill=1, width=2 * corridor, joint='curve')
    allowed = np.array(mask)
    def lowest(x, y):
        i0, j0 = max(0, int(x) - corridor), max(0, int(y) - corridor)
        window = height[j0:int(y) + corridor + 1, i0:int(x) + corridor + 1]
        # only cells of the corridor itself, or the end would be cut off from the rest
        window = np.where(allowed[j0:int(y) + corridor + 1, i0:int(x) + corridor + 1], window, np.inf)
        j, i = np.unravel_index(np.argmin(window), window.shape)
        return i0 + i, j0 + j
    start, goal = lowest(*points[0]), lowest(*points[-1])
    # the valley floor around each cell, to measure heights against
    r = corridor
    floor = {}
    small = np.array([[height[j:j + 8, i:i + 8].min() for i in range(0, SIZE, 8)] for j in range(0, SIZE, 8)])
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
            if not inside(*n) or not allowed[n[1], n[0]]:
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
                    mask = Image.new('1', (SIZE, SIZE))
                    ImageDraw.Draw(mask).line(path, fill=1, width=3 if big else 1, joint='curve')
                    cover[np.array(mask)] = 1
                run = []

# towns the world-wide data is too coarse for, given in the place file
ys, xs_ = np.mgrid[0:SIZE, 0:SIZE]
for lat, lon, radius in place.get('builtup', []):
    x, y = cell(lon, lat)
    d = np.hypot(xs_ - x, ys - y) * CELL + 180 * np.sin(np.arctan2(ys - y, xs_ - x) * 5 + lat * 1000)
    cover[(d < radius) & (cover == 0)] = 2

# lakes it lacks: in the laser data a lake is perfectly flat, so flood outwards from a point in it
for lat, lon in place.get('lakes', []):
    x, y = (int(round(v)) for v in cell(lon, lat))
    flat = np.abs(height - height[y, x]) < 0.6
    seen, queue = {(x, y)}, [(x, y)]
    while queue:
        i, j = queue.pop()
        for n in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
            if n not in seen and inside(*n) and flat[n[1], n[0]]:
                seen.add(n)
                queue.append(n)
    print('lake at', lat, lon, f'{len(seen) * CELL ** 2 / 1e6:.1f} km2')
    for i, j in seen:
        cover[j, i] = 1

# water lies flat
pad = np.pad(height, 2, mode='edge')
low = np.min([pad[2 + a:2 + a + SIZE, 2 + b:2 + b + SIZE] for a in range(-2, 3) for b in range(-2, 3)], axis=0)
level[cover == 1] = low[cover == 1]
if lakes.any():
    cover[lakes] = 1
    level[lakes] = np.minimum(level[lakes], np.percentile(height[lakes], 20))

h = np.round(level).astype(np.int32)
d = np.diff(np.diff(h, axis=0, prepend=0), axis=1, prepend=0).astype('<i2')
raw = d.view(np.uint8).reshape(-1, 2)
blob = gzip.compress(raw[:, 0].tobytes() + raw[:, 1].tobytes() + cover.tobytes(), 9, mtime=0)
Path(f"data/{place['id']}.bin").write_bytes(blob)
print(f'heights {h.min()}..{h.max()} m, water {np.mean(cover == 1):.1%}, town {np.mean(cover == 2):.1%}, {len(blob) / 1e6:.2f} MB')

# a preview picture, north up
shade = np.clip(0.8 + np.gradient(level, axis=1) / 60, 0.4, 1.2)
rgb = np.zeros((SIZE, SIZE, 3))
for limit, colour in ((-1e9, (110, 150, 80)), (500, (70, 115, 60)), (1600, (135, 125, 110)), (1900, (235, 238, 242))):
    rgb[level > limit] = colour
rgb[cover == 2] = (170, 150, 140)
rgb[cover == 1] = (50, 110, 170)
Image.fromarray(np.clip(rgb * shade[..., None], 0, 255).astype(np.uint8)[::-1]).resize((1024, 1024)).save(f"/tmp/{place['id']}.png")
