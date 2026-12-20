"""LunarMap Static: local gazetteer queries and observer geometry."""
import gzip
import hashlib
import json
import math
import re
import struct
import zipfile
import unicodedata
from typing import Any, Dict, List
from pathlib import Path
import orbit

# Hide the observing list only. The lunar libration calculation is independent.
_HIDDEN_FEATURE_CLASSES = frozenset({'libration'})

_MIN_DIAMETER_BY_ZOOM = {
    0: 40.0, 1: 25.0, 2: 15.0, 3: 8.0, 4: 4.0, 5: 2.0, 6: 1.0,
    7: 0.5, 8: 0.0, 9: 0.0, 10: 0.0, 11: 0.0, 12: 0.0,
}
#: Classes that are meaningful even when the feature is a point, so the size
#: filter above must not drop them.
_POINT_CLASSES = frozenset({
    "statio", "lunar100", "impact", "albedo", "imp", "other",
    # Named tracts are large, but a small lake in a close-up must not be
    # dropped by the diameter floor before the client can weigh it.
    "mare", "lacus", "sinus", "palus",
})
#: The simulator's DEFAULT_OFF_CLASSES: a first look at the Moon is not a
#: catalogue of domes or observing lists; 着陆点 is on from the start.  Keep
#: both pages on the same first paint.
DEFAULT_OFF_CLASSES = frozenset({
    "basin", "dome", "pit", "pyroclastic", "imp", "impact",
    "lunar100", "other",
})


def _finite(value: Any, default: float = float("nan")) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return number if math.isfinite(number) else default


def _fold_search(text: Any) -> str:
    """Fold a search string for the letters a keyboard may not carry.

    ``Stöfler`` has to be found by typing ``stoufler`` or ``stofller`` -- the
    combining marks of NFKD disappear, and the German/CJK alternatives that do
    not decompose are spelled out.  The same fold is applied to both the query
    and the haystack.
    """
    folded = unicodedata.normalize("NFKD", str(text or ""))
    folded = "".join(ch for ch in folded if not unicodedata.combining(ch))
    folded = folded.casefold()
    for source, target in (("ß", "ss"), ("ø", "o"), ("æ", "ae"), ("œ", "oe"),
                           ("ł", "l"), ("đ", "d")):
        folded = folded.replace(source, target)
    return " ".join(folded.split())


MIN_ZOOM, MAX_ZOOM = 0, 8


def _crater_labels(data):
    """Sorted V5.1 records: little-endian IAU ID (uint16), lon/lat (int32 microdegrees)."""
    try:
        raw = (data/'crater_labels_v5_1.bin').read_bytes()
    except (OSError, zipfile.BadZipFile):
        return {}
    # Pin this release so damaged or mismatched files fall back as a whole.
    if hashlib.sha256(raw).hexdigest() != "d51a121d8645cea6dd7ca6ed22739f9b34eb969ebe323c1e535dac4ac7ee4df4":
        return {}
    return {str(fid): {'lon': lon / 1_000_000, 'lat': lat / 1_000_000}
            for fid, lon, lat in struct.iter_unpack('<Hii', raw)}


def _index_crater_families(features):
    """Group exact catalogue names, independent of language and label settings."""
    groups = {}
    for row in features:
        if row['class'] == 'crater':
            parent = re.sub(r'\s+[A-Z]{1,2}$', '', row['name_en'].strip())
            groups.setdefault(parent, []).append(row)
    families = {}
    for members in groups.values():
        if len(members) < 2:
            continue
        # Some satellite groups have no primary crater in the catalogue.
        key = str(members[0]['id'])
        for row in members:
            row['family_id'] = key
        families[key] = members
    return families


class MapService:
    def __init__(self, root, resources=None):
        data = (resources or Path(root))/'data'
        catalog = data/'catalog.json.gz'
        with catalog.open('rb') as raw, gzip.open(raw, 'rt', encoding='utf8') as f:
            catalogue = json.load(f)
        self.layers = catalogue['layers']
        self.layers['max_zoom'] = MAX_ZOOM
        self.layers['layers'] = [layer for layer in self.layers['layers']
                                 if layer['id'] not in _HIDDEN_FEATURE_CLASSES]
        self.layers['feature_classes'] = [key for key in self.layers['feature_classes']
                                          if key not in _HIDDEN_FEATURE_CLASSES]
        self.full = [row for row in catalogue['features'] if row['class'] not in _HIDDEN_FEATURE_CLASSES]
        labels = _crater_labels(data)
        for row in self.full:
            if row['class'] == 'crater' and row['feature_id'] in labels:
                row['label_center'] = labels[row['feature_id']]
        self.crater_families = _index_crater_families(self.full)
        self.classes = {layer['id'] for layer in self.layers['layers'] if layer['type']=='features'}
        self.rows = [{k:v for k,v in row.items() if k != 'outline'} for row in self.full]
        self.names = [_fold_search(' '.join((r['name'], r['name_en'], r['name_zh']))) for r in self.rows]
        self.session = orbit.init_kernels(Path(root)/'kernels', 'recent', ())

    def feature_query(self, query: Dict[str, Any]) -> Dict[str, Any]:
        rows = self.rows
        classes = {
            part for part in str(query.get("classes", "") or "").split(",") if part
        }
        if not classes:
            classes = self.classes - DEFAULT_OFF_CLASSES
        else:
            classes &= self.classes
        west = _finite(query.get("west"), -180.0)
        east = _finite(query.get("east"), 180.0)
        south = _finite(query.get("south"), -90.0)
        north = _finite(query.get("north"), 90.0)
        zoom = int(_finite(query.get("zoom"), 0.0))
        zoom = max(MIN_ZOOM, min(MAX_ZOOM, zoom))
        min_diameter = _MIN_DIAMETER_BY_ZOOM.get(zoom, 0.0)
        limit = int(max(1, min(12000, _finite(query.get("limit"), 2000.0))))

        def in_lon(lon: float, margin: float = 0.0) -> bool:
            if west <= east:
                return west - margin <= lon <= east + margin
            return lon >= west - margin or lon <= east + margin

        want_outlines = str(query.get("outlines", "") or "") in ("1", "true", "yes")
        shown: List[Dict[str, Any]] = []
        total = 0
        for index, row in enumerate(rows):
            if row["class"] not in classes:
                continue
            # A large formation can be on screen while its catalogue centre is
            # outside the viewport.  Filtering on the centre alone dropped it
            # from the catalogue as soon as the reader zoomed in, and its label
            # vanished with it.  Let its own diameter reach into the query.
            diameter = max(0.0, float(row.get("diameter_km") or 0.0))
            radius_deg = (
                math.degrees((diameter / 2.0) / 1737.4) if diameter > 0.0 else 0.0
            )
            centre = row.get("label_center", row)
            lat, lon = centre["lat"], centre["lon"]
            if radius_deg > 0.0:
                if not (south - radius_deg <= lat <= north + radius_deg):
                    continue
                lon_margin = min(
                    180.0,
                    radius_deg / max(0.05, math.cos(math.radians(lat))),
                )
                if not in_lon(lon, lon_margin):
                    continue
            elif not (south <= lat <= north and in_lon(lon)):
                continue
            if (row["diameter_km"] < min_diameter
                    and row["class"] not in _POINT_CLASSES
                    and row["diameter_km"] > 0.0):
                continue
            total += 1
            if len(shown) < limit:
                if want_outlines:
                    row = self.full[index]
                shown.append(row)
        return {
            "features": shown,
            "total": total,
            "shown": len(shown),
            "classes": sorted(classes),
            "min_diameter_km": min_diameter,
            "zoom": zoom,
            "outlines": want_outlines,
            "outlines_available": True,
        }

    def search(self, query):
        text = _fold_search(query.get('q',''))
        if not text:
            return {'query':'', 'results':[]}
        limit = min(50,max(1,int(_finite(query.get('limit'),20))))
        found = [row for row,folded in zip(self.rows,self.names) if text in folded]
        found.sort(key=lambda r: (not _fold_search(r['name']).startswith(text),-r['diameter_km']))
        return {'query':text, 'results':found[:limit]}

    def observer(self, query: Dict[str, Any]) -> Dict[str, Any]:
        """Current Moon phase geometry for the map's date/observer fields."""
        lat = _finite(query.get("lat"), 0.0)
        lon = _finite(query.get("lon"), 0.0)
        when = query.get("when") or None
        height_m = _finite(query.get("height_m"), 0.0)
        observer = orbit.Observer(lat=lat, lon=lon, height_km=height_m / 1000.0)
        state = orbit.moon_state(observer=observer, when=when)
        lib = state.libration
        phase = state.phase
        return {
            "when_utc": state.when_utc.isoformat(),
            "observer": {"lat": float(observer.lat), "lon": float(observer.lon)},
            "subsolar": {
                "lon": float(lib.subsolar_lon_deg),
                "lat": float(lib.subsolar_lat_deg),
            },
            "sub_earth": {
                "lon": float(lib.sub_earth_lon_deg),
                "lat": float(lib.sub_earth_lat_deg),
            },
            "colongitude": float(lib.colongitude_deg),
            "phase": {
                "label": phase.label,
                "name_zh": phase.name_zh,
                "name_en": phase.name_en,
                "illumination_percent": float(phase.illuminated_percent_geo),
                "phase_angle_deg": float(phase.phase_angle_geo_deg),
                "age_days": float(phase.age_days),
            },
            "moon": {
                "azimuth_deg": float(state.azimuth_deg),
                "elevation_deg": float(state.elevation_deg),
                "distance_km": float(state.geo_distance_km),
                "topo_distance_km": float(state.topo_distance_km),
                "angular_diameter_arcsec": float(state.angular_diameter_arcsec),
                "ra_hours": float(state.ra_hours),
                "dec_deg": float(state.dec_deg),
                "elongation_deg": float(state.elongation_deg),
                "sun_elevation_deg": float(state.sun_elevation_deg),
                "velocity_kms": float(state.velocity_kms),
                "light_time_s": float(state.light_time_s),
            },
        }
