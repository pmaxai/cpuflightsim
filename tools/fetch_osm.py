#!/usr/bin/env python3
"""Turns OpenStreetMap extracts into the few things the map needs. Runs on GitHub (see
.github/workflows/mapdata.yml), which can reach the extracts.

  fetch_osm.py OUT_DIR FILE.osm.pbf... [--points FILE.osm.pbf] [--within OUTLINE.poly]

With --within, "inside" is the outline of the extract (as Geofabrik publishes it) instead of the
borders found in the data: a region border that does not close would drop the whole region.

Only what lies inside Austria (or the outline given) is kept. Writes into OUT_DIR:

lines.json.gz     [[kind, lon, lat, lon, lat, ...], ...] in 1e-5 degrees; kind 0 motorway,
                  1 railway, 2 main road, 3 lesser road, 4 river, 5 canal. Tunnels are left out.
buildings.bin.gz  per building 12 bytes, little endian: lon, lat (int32, 1e-7 degrees),
                  length, width (metres), direction of the length (0..179 degrees from north),
                  levels (0: not mapped, 255: a glasshouse)
objects.json.gz   [[kind, lat, lon], ...] in 1e-5 degrees, of the file given with --points;
                  kind 0 windmill, 1 wind turbine
runways.json      [[ref, surface, lat, lon, lat, lon], ...] to place airfields by
ground.bin.gz     a JSON line {"i0","j0","cols","rows"}, then one byte per 75 m cell of the
                  game's grid, south row first: 0 outside, 1 open, 2 forest, 3 residential,
                  4 industry and commerce, 5 water, 6 farmland, 7 meadow and grass, 8 rock, 9 ice

Data (c) OpenStreetMap contributors, Open Database License (ODbL) 1.0.
"""
import gzip, json, math, struct, sys
from pathlib import Path
import numpy as np
import osmium
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).parent))
from geo import project, unproject

CELL = 75.0
I0, J0, COLS, ROWS = -13312, -9728, 17920, 19456  # covers the grid of tools/make_terrain.py
ROADS = {'motorway': 0, 'trunk': 0, 'primary': 2, 'secondary': 2, 'tertiary': 3}
LANDUSE = {'forest': 2, 'residential': 3, 'industrial': 4, 'commercial': 4, 'retail': 4,
           'farmland': 6, 'orchard': 6, 'vineyard': 6, 'meadow': 7, 'grass': 7, 'reservoir': 5, 'basin': 5}
NATURAL = {'wood': 2, 'water': 5, 'bare_rock': 8, 'scree': 8, 'glacier': 9, 'grassland': 7}

def metres(lon, lat):
    return project(float(lon), float(lat))

def thin(points, far):
    """Douglas-Peucker: drop the points that lie within `far` metres of the line."""
    if len(points) < 3:
        return points
    xy = np.stack(project(*np.array(points).T), axis=1)
    keep = np.zeros(len(points), bool)
    keep[0] = keep[-1] = True
    todo = [(0, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d, p = xy[b] - xy[a], xy[a + 1:b] - xy[a]
        length = math.hypot(*d)
        away = np.abs(p[:, 0] * d[1] - p[:, 1] * d[0]) / length if length > 0 else np.hypot(p[:, 0], p[:, 1])
        n = int(away.argmax())
        if away[n] > far:
            keep[a + 1 + n] = True
            todo += [(a, a + 1 + n), (a + 1 + n, b)]
    return [p for p, k in zip(points, keep) if k]

class Read(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.lines, self.buildings, self.seen = [], [], set()
        self.ground = Image.new('L', (COLS, ROWS), 1)
        self.borders = Image.new('1', (COLS, ROWS))
        self.areas = []  # (class, outer, inners), drawn largest first
        self.runways = []

    def way(self, w):
        tags = w.tags
        kind = ROADS.get(tags.get('highway'))
        if tags.get('railway') == 'rail' and 'service' not in tags:
            kind = 1
        if tags.get('waterway') == 'river':
            kind = 4
        elif tags.get('waterway') == 'canal':
            kind = 5
        building = 'building' in tags and w.is_closed()
        if tags.get('aeroway') == 'runway' and not w.is_closed() and len(w.nodes) > 1:
            a, b = w.nodes[0], w.nodes[-1]
            if a.location.valid() and b.location.valid():
                self.runways.append([tags.get('ref', ''), tags.get('surface', ''), round(a.lat, 5), round(a.lon, 5), round(b.lat, 5), round(b.lon, 5)])
        if (kind is None and not building) or ('w', w.id) in self.seen:
            return
        self.seen.add(('w', w.id))
        try:
            points = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if building:
            self.building(points, tags.get('building:levels'), tags.get('building') in ('greenhouse', 'glasshouse'))
        elif tags.get('tunnel') not in ('yes', 'culvert'):
            self.lines.append((kind, thin(points, 8)))

    def building(self, points, levels, glass):
        if len(points) < 4:
            return
        xy = np.stack(project(*np.array(points[:-1]).T), axis=1)
        edges = np.roll(xy, -1, axis=0) - xy
        e = edges[np.hypot(edges[:, 0], edges[:, 1]).argmax()]
        turn = math.atan2(e[0], e[1])  # from north
        c, s = math.cos(turn), math.sin(turn)
        along, across = xy[:, 0] * s + xy[:, 1] * c, xy[:, 0] * c - xy[:, 1] * s
        length, width = np.ptp(along), np.ptp(across)
        if length * width < 25:
            return
        u, v = (along.max() + along.min()) / 2, (across.max() + across.min()) / 2
        x, z = u * s + v * c, u * c - v * s
        if width > length:
            length, width, turn = width, length, turn + math.pi / 2
        try:
            high = min(254, max(0, int(float(levels or 0))))
        except ValueError:
            high = 0
        if glass:
            high = 255
        lon, lat = unproject(x, z)
        self.buildings.append((round(float(lon) * 1e7), round(float(lat) * 1e7),
                               min(255, round(length)), min(255, round(width)), round(math.degrees(turn)) % 180, high))

    def area(self, a):
        tags = a.tags
        country = tags.get('boundary') == 'administrative' and (
            tags.get('ISO3166-1') == 'AT')
        value = LANDUSE.get(tags.get('landuse')) or NATURAL.get(tags.get('natural'))
        if not value and not country or ('a', a.id) in self.seen:
            return
        self.seen.add(('a', a.id))
        def cells(ring):
            return [((x / CELL) - I0, (z / CELL) - J0) for x, z in (metres(n.lon, n.lat) for n in ring)]
        for outer in a.outer_rings():
            o, holes = cells(outer), [cells(r) for r in a.inner_rings(outer)]
            if country:
                draw = ImageDraw.Draw(self.borders)
                draw.polygon(o, fill=1)  # holes are enclaves, and they are wanted too
            else:
                xs, ys = [p[0] for p in o], [p[1] for p in o]
                size = (max(xs) - min(xs)) * (max(ys) - min(ys))
                if size > 0.3:  # smaller than a cell: not to be seen
                    self.areas.append((size, value, o, holes))

class Points(osmium.SimpleHandler):
    """Windmills and wind turbines: mapped as points, or as the outline of the mill."""
    def __init__(self):
        super().__init__()
        self.objects = []

    def kind(self, tags):
        if tags.get('man_made') == 'windmill':
            return 0
        if tags.get('power') == 'generator' and tags.get('generator:source') == 'wind':
            # the small ones on roofs and farms are not to be seen
            if tags.get('generator:type') == 'vertical_axis' or tags.get('location') == 'roof':
                return None
            return 1
        return None

    def node(self, n):
        k = self.kind(n.tags)
        if k is not None and n.location.valid():
            self.objects.append((k, n.location.lat, n.location.lon))

    def way(self, w):
        k = self.kind(w.tags)
        if k is not None:
            at = [(n.lat, n.lon) for n in w.nodes if n.location.valid()]
            if at:
                self.objects.append((k, sum(a for a, _ in at) / len(at), sum(b for _, b in at) / len(at)))

def outline(path, borders):
    """Draws a .poly file: a name, then rings of "lon lat" lines, each closed by END; "!" marks a hole."""
    draw, ring, hole = ImageDraw.Draw(borders), None, False
    for line in Path(path).read_text().split('\n')[1:]:
        words = line.split()
        if not words:
            continue
        if ring is None:
            if words[0] != 'END':
                ring, hole = [], words[0].startswith('!')
        elif words[0] == 'END':
            x, z = project(*np.array(ring).T)
            draw.polygon(list(zip(x / CELL - I0, z / CELL - J0)), fill=0 if hole else 1)
            ring = None
        else:
            ring.append((float(words[0]), float(words[1])))

def main():
    within_file = None
    if '--within' in sys.argv:
        at = sys.argv.index('--within')
        within_file = sys.argv[at + 1]
        del sys.argv[at:at + 2]
    points_file = None
    if '--points' in sys.argv:
        at = sys.argv.index('--points')
        points_file = sys.argv[at + 1]
        del sys.argv[at:at + 2]
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    read = Read()
    for f in sys.argv[2:]:
        read.apply_file(f, locations=True, idx='flex_mem')
    if within_file:
        read.borders = Image.new('1', (COLS, ROWS))
        outline(within_file, read.borders)
    inside = np.array(read.borders)
    if not inside.any():
        raise SystemExit('neither boundary was found')
    def within(lon, lat):
        x, z = metres(lon, lat)
        i, j = int(x // CELL) - I0, int(z // CELL) - J0
        return 0 <= i < COLS and 0 <= j < ROWS and bool(inside[j, i])

    lines = []
    for kind, points in read.lines:
        if any(within(*p) for p in points):
            lines.append([kind] + [round(v * 1e5) for p in points for v in p])
    with gzip.open(out / 'lines.json.gz', 'wt') as f:
        json.dump(lines, f, separators=(',', ':'))

    points = Points()
    if points_file:
        points.apply_file(points_file, locations=True, idx='flex_mem')
    with gzip.open(out / 'objects.json.gz', 'wt') as f:
        json.dump([[k, round(lat * 1e5), round(lon * 1e5)] for k, lat, lon in points.objects if within(lon, lat)], f, separators=(',', ':'))

    with open(out / 'runways.json', 'w') as f:
        json.dump([r for r in read.runways if within(r[3], r[2])], f)

    # sorted by place, so that it packs well
    buildings = sorted((b for b in read.buildings if within(b[0] / 1e7, b[1] / 1e7)),
                       key=lambda b: (b[1] // 100000, b[0]))
    with gzip.open(out / 'buildings.bin.gz', 'wb') as f:
        for b in buildings:
            f.write(struct.pack('<iiBBBB', *b))

    ground = read.ground
    draw = ImageDraw.Draw(ground)
    # large areas first, so that a clearing or a pond inside them stays
    for _, value, outer, holes in sorted(read.areas, key=lambda a: -a[0]):
        if holes:  # on a mask only as large as the area: one of the whole map takes seconds each
            left, bottom = max(0, int(min(p[0] for p in outer))), max(0, int(min(p[1] for p in outer)))
            right, top = min(COLS, int(max(p[0] for p in outer)) + 2), min(ROWS, int(max(p[1] for p in outer)) + 2)
            if right <= left or top <= bottom:
                continue
            mask = Image.new('1', (right - left, top - bottom))
            m = ImageDraw.Draw(mask)
            m.polygon([(x - left, y - bottom) for x, y in outer], fill=1)
            for h in holes:
                m.polygon([(x - left, y - bottom) for x, y in h], fill=0)
            ground.paste(value, (left, bottom, right, top), mask)
        else:
            draw.polygon(outer, fill=value)
    cells = np.array(ground, np.uint8)
    cells[~inside] = 0
    with gzip.open(out / 'ground.bin.gz', 'wb') as f:
        f.write((json.dumps({'i0': I0, 'j0': J0, 'cols': COLS, 'rows': ROWS}) + '\n').encode())
        f.write(cells.tobytes())
    print(f'{len(points.objects)} mills and turbines, {len(lines)} lines, {len(buildings)} buildings, {int(inside.sum())} cells inside')

main()
