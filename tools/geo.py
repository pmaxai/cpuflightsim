"""The map's projection (see src/geo.ts), for numbers or numpy arrays."""
import json, math
from pathlib import Path
import numpy as np

_c = json.loads((Path(__file__).parent.parent / 'places' / 'austria.json').read_text())
(LAT0, LON0), (_P1, _P2) = _c['origin'], _c['parallels']
R = 6371000.0

def _t(lat):
    return np.tan(math.pi / 4 + np.radians(lat) / 2)

_N = math.log(math.cos(math.radians(_P1)) / math.cos(math.radians(_P2))) / math.log(_t(_P2) / _t(_P1))
_F = math.cos(math.radians(_P1)) * _t(_P1) ** _N / _N
_RHO0 = R * _F / _t(LAT0) ** _N

def project(lon, lat):
    if type(lon) is float and type(lat) is float:  # one point, many millions of times: much faster
        r = R * _F / math.tan(math.pi / 4 + math.radians(lat) / 2) ** _N
        a = _N * math.radians(lon - LON0)
        return r * math.sin(a), _RHO0 - r * math.cos(a)
    r = R * _F / _t(lat) ** _N
    a = _N * np.radians(np.asarray(lon) - LON0)
    return r * np.sin(a), _RHO0 - r * np.cos(a)

def unproject(x, z):
    """-> lon, lat"""
    r = np.hypot(x, _RHO0 - z)
    lat = np.degrees(2 * np.arctan((R * _F / r) ** (1 / _N)) - math.pi / 2)
    return LON0 + np.degrees(np.arctan2(x, _RHO0 - z)) / _N, lat
