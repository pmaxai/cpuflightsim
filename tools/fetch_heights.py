#!/usr/bin/env python3
"""Fetches heights and water masks south of the area covered by Sonny's model, from the
Copernicus GLO-30 elevation model, and writes them in the layout tools/make_terrain.py reads.
Runs on GitHub (see .github/workflows/mapdata.yml).

  fetch_heights.py OUT_DIR

Writes per degree square N45E013.hgt.gz (int16, big endian, north row first; 3601 x 3601, west of
9 degrees east and from 49 north 1201 x 1201, which is enough for cells of 75 m and a ninth of the size) and
N45E013.wbm.gz (the same grid, one byte: 0 land, 1 sea, 2 lake, 3 river).

Copernicus DEM (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018,
provided under COPERNICUS by the European Union and ESA; all rights reserved.
"""
import gzip, io, sys, urllib.error, urllib.request
from pathlib import Path
import numpy as np
import tifffile

SQUARES = [(lat, lon) for lat in range(41, 46) for lon in range(9, 18)] + [(lat, lon) for lat in range(40, 50) for lon in range(-1, 9)]
# north of Sonny's area, up to Berlin (and the corner of the map beyond Amsterdam)
SQUARES += [(49, -2), (49, 18)] + [(lat, lon) for lat in range(50, 54) for lon in range(-2, 19)]
BASE = 'https://copernicus-dem-30m.s3.amazonaws.com'

def get(url):
    with urllib.request.urlopen(url, timeout=600) as r:
        return tifffile.imread(io.BytesIO(r.read()))

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for lat, lon in SQUARES:
    east = f'E{lon:03}' if lon >= 0 else f'W{-lon:03}'
    name = f'Copernicus_DSM_COG_10_N{lat:02}_00_{east}_00'
    try:
        heights = get(f'{BASE}/{name}_DEM/{name}_DEM.tif')
        mask = get(f'{BASE}/{name}_DEM/AUXFILES/{name}_WBM.tif')
    except urllib.error.HTTPError as e:
        if e.code not in (403, 404):
            raise
        # no tile: nothing but sea there
        heights, mask = np.zeros((3600, 3600), np.float32), np.ones((3600, 3600), np.uint8)
    if heights.shape[1] != 3600:  # from 50 degrees north on there are fewer samples to a degree of longitude
        columns = np.arange(3600) * heights.shape[1] // 3600
        heights, mask = heights[:, columns], mask[:, columns]
    assert heights.shape == mask.shape == (3600, 3600), (heights.shape, mask.shape)
    # the last row and column belong to the neighbours: repeat ours
    h = np.pad(np.round(heights).astype('>i2'), ((0, 1), (0, 1)), mode='edge')
    w = np.pad(mask.astype(np.uint8), ((0, 1), (0, 1)), mode='edge')
    if lon < 9 or lat >= 49:  # every third sample, each the average of the 3 x 3 around it
        sums = np.cumsum(np.cumsum(np.pad(h.astype(np.int64), ((2, 1), (2, 1)), mode='edge'), axis=0), axis=1)
        a, b = sums[:-3:3], sums[3::3]
        h = np.round((b[:, 3::3] - a[:, 3::3] - b[:, :-3:3] + a[:, :-3:3]) / 9).astype('>i2')
        w = w[::3, ::3]
        assert h.shape == w.shape == (1201, 1201), h.shape
    for ext, data in (('hgt', h.astype('>i2')), ('wbm', w)):
        with gzip.open(out / f'N{lat:02}{east}.{ext}.gz', 'wb', compresslevel=6) as f:
            f.write(data.tobytes())
    print(f'N{lat}{east}: {heights.min():.0f}..{heights.max():.0f} m, sea {np.mean(mask == 1):.0%}')
