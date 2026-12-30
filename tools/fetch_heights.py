#!/usr/bin/env python3
"""Fetches heights and water masks south of the area covered by Sonny's model, from the
Copernicus GLO-30 elevation model, and writes them in the layout tools/make_terrain.py reads.
Runs on GitHub (see .github/workflows/mapdata.yml).

  fetch_heights.py OUT_DIR

Writes per degree square N45E013.hgt.gz (3601 x 3601 int16, big endian, north row first) and
N45E013.wbm.gz (the same grid, one byte: 0 land, 1 sea, 2 lake, 3 river).

Copernicus DEM (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018,
provided under COPERNICUS by the European Union and ESA; all rights reserved.
"""
import gzip, io, sys, urllib.error, urllib.request
from pathlib import Path
import numpy as np
import tifffile

SQUARES = [(lat, lon) for lat in range(41, 46) for lon in range(9, 18)]
BASE = 'https://copernicus-dem-30m.s3.amazonaws.com'

def get(url):
    with urllib.request.urlopen(url, timeout=600) as r:
        return tifffile.imread(io.BytesIO(r.read()))

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for lat, lon in SQUARES:
    name = f'Copernicus_DSM_COG_10_N{lat:02}_00_E{lon:03}_00'
    try:
        heights = get(f'{BASE}/{name}_DEM/{name}_DEM.tif')
        mask = get(f'{BASE}/{name}_DEM/AUXFILES/{name}_WBM.tif')
    except urllib.error.HTTPError as e:
        if e.code not in (403, 404):
            raise
        # no tile: nothing but sea there
        heights, mask = np.zeros((3600, 3600), np.float32), np.ones((3600, 3600), np.uint8)
    assert heights.shape == mask.shape == (3600, 3600), (heights.shape, mask.shape)
    # the last row and column belong to the neighbours: repeat ours
    h = np.pad(np.round(heights).astype('>i2'), ((0, 1), (0, 1)), mode='edge')
    w = np.pad(mask.astype(np.uint8), ((0, 1), (0, 1)), mode='edge')
    for ext, data in (('hgt', h.astype('>i2')), ('wbm', w)):
        with gzip.open(out / f'N{lat:02}E{lon:03}.{ext}.gz', 'wb', compresslevel=6) as f:
            f.write(data.tobytes())
    print(f'N{lat}E{lon:03}: {heights.min():.0f}..{heights.max():.0f} m, sea {np.mean(mask == 1):.0%}')
