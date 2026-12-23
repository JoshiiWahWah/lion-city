"""Turn an Overpass JSON extract of OpenStreetMap into Lion City 3D map data (true 1:1 scale, metres).

usage: python -E -P tools/osm_to_city.py <overpass.json> <out.json> <south> <west> <north> <east> [more boxes] [--origin LAT LON]
needs: shapely (pip install --user shapely)

The query that produced the Marina Bay + CBD extract is tools/overpass-marina-cbd.txt.
Output is derived from OpenStreetMap, so it is under the ODbL (see 3d/data/LICENSE.md).
Coordinates: x east, z south, in decimetres (integers), relative to the middle of the box, or to --origin.
"""
import json, math, re, sys
from shapely.geometry import LineString, Polygon, box, MultiPolygon
from shapely.ops import polygonize, unary_union, linemerge
from shapely.strtree import STRtree
from shapely.validation import make_valid

args = sys.argv[1:]
ORIGIN = None
if '--origin' in args:
    i = args.index('--origin'); ORIGIN = float(args[i + 1]), float(args[i + 2]); del args[i:i + 3]
src, out, v = args[0], args[1], [float(a) for a in args[2:]]
BOXES = [v[i:i + 4] for i in range(0, len(v), 4)]  # south, west, north, east of each part
S, W, N, E = min(b[0] for b in BOXES), min(b[1] for b in BOXES), max(b[2] for b in BOXES), max(b[3] for b in BOXES)
LAT0, LON0 = ORIGIN or ((S + N) / 2, (W + E) / 2)
KX, KZ = math.cos(math.radians(LAT0)) * 111320.0, 110574.0
el = json.load(open(src, encoding='utf-8'))['elements']
nodes = {e['id']: (e['lon'], e['lat']) for e in el if e['type'] == 'node'}
ways = {e['id']: e for e in el if e['type'] == 'way'}
rels = [e for e in el if e['type'] == 'relation']
BBOX_LL = unary_union([box(w, s, e, n) for s, w, n, e in BOXES])


def xz(lon, lat):
    return ((lon - LON0) * KX, -(lat - LAT0) * KZ)


def ll_coords(wid):
    w = ways.get(wid)
    if not w: return None
    try: return [nodes[n] for n in w['nodes']]
    except KeyError: return None


def num(v):
    if v is None: return None
    m = re.match(r'\s*(-?\d+(?:\.\d+)?)', str(v).replace(',', '.'))
    return float(m.group(1)) if m else None


def assemble(member_ways):
    """Join way coordinate lists end to end into closed rings (lon/lat)."""
    segs = [c for c in (ll_coords(w) for w in member_ways) if c and len(c) >= 2]
    rings = []
    while segs:
        ring = list(segs.pop())
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == ring[-1]: ring += s[1:]
                elif s[-1] == ring[-1]: ring += s[::-1][1:]
                elif s[-1] == ring[0]: ring = s[:-1] + ring
                elif s[0] == ring[0]: ring = s[::-1][:-1] + ring
                else: continue
                segs.pop(i); changed = True; break
        if ring[0] == ring[-1] and len(ring) >= 4: rings.append(ring)
    return rings


def polys_of(e):
    """Shapely polygons (lon/lat) for a closed way or a multipolygon relation."""
    if e['type'] == 'way':
        c = ll_coords(e['id'])
        if not c or len(c) < 4 or c[0] != c[-1]: return []
        p = Polygon(c)
    else:
        outer = assemble([m['ref'] for m in e['members'] if m['type'] == 'way' and m.get('role') in ('outer', '', 'outline')])
        inner = assemble([m['ref'] for m in e['members'] if m['type'] == 'way' and m.get('role') == 'inner'])
        if not outer: return []
        inner_p = [Polygon(r) for r in inner]
        res = []
        for r in outer:
            o = Polygon(r)
            holes = [list(i.exterior.coords) for i in inner_p if o.contains(i.representative_point())]
            res.append(Polygon(r, holes))
        p = MultiPolygon(res) if len(res) > 1 else res[0]
    if not p.is_valid: p = make_valid(p)
    return [g for g in getattr(p, 'geoms', [p]) if isinstance(g, Polygon) and g.area > 0]


def ring_dm(coords):
    flat = []
    for lon, lat in coords[:-1]:
        x, z = xz(lon, lat); flat += [round(x * 10), round(z * 10)]
    return flat


def poly_out(p):
    o = {'p': ring_dm(list(p.exterior.coords))}
    if p.interiors: o['h'] = [ring_dm(list(i.coords)) for i in p.interiors]
    return o


def clip(polys):
    res = []
    for p in polys:
        q = p.intersection(BBOX_LL)
        for g in getattr(q, 'geoms', [q]):
            if isinstance(g, Polygon) and g.area > 1e-10: res.append(g)
    return res


# ---------------------------------------------------------------- buildings
COLOURS = {'white': '#eeeeea', 'grey': '#9a9a9a', 'gray': '#9a9a9a', 'beige': '#d8c8a8', 'brown': '#8a6a4a', 'red': '#b0483c',
           'yellow': '#d8c060', 'blue': '#5878a8', 'green': '#5a8a5a', 'black': '#2a2a2a', 'silver': '#b8bcc0', 'orange': '#d88848'}


def height_of(t, area_m2):
    h, mh = num(t.get('height')), num(t.get('min_height'))
    lv, mlv = num(t.get('building:levels')), num(t.get('building:min_level'))
    if (h is None or h <= 0) and lv: h = lv * 3.4 + 1
    if mh is None and mlv: mh = mlv * 3.4
    mh = mh or 0
    if h is None or h <= mh:
        kind = t.get('building') or ''
        h = mh + (4 if kind == 'roof' else 9 if area_m2 < 400 else 16 if area_m2 < 3000 else 24)
    if t.get('building') == 'roof' and mh == 0: mh = max(0, h - 1)
    return round(h, 1), round(mh, 1)


def colour_of(t):
    c = (t.get('building:colour') or t.get('colour') or '').strip().lower()
    if re.fullmatch(r'#[0-9a-f]{6}', c): return c
    return COLOURS.get(c)


def underground(t):
    return t.get('location') == 'underground' or (num(t.get('layer')) or 0) < 0 or t.get('building') in ('no', 'demolished')


part_src = [e for e in list(ways.values()) + rels if 'tags' in e and e['tags'].get('building:part', 'no') != 'no' and not underground(e['tags'])]
bldg_src = [e for e in list(ways.values()) + rels if 'tags' in e and e['tags'].get('building', 'no') != 'no'
            and 'building:part' not in e['tags'] and not underground(e['tags'])]
parts = [(p, e['tags']) for e in part_src for p in polys_of(e)]
part_pts = [p.representative_point() for p, _ in parts]
tree = STRtree(part_pts) if part_pts else None
buildings, skipped_outlines = [], 0
for e in bldg_src:
    for p in polys_of(e):
        if not BBOX_LL.contains(p.representative_point()): continue
        if tree is not None and any(p.contains(part_pts[i]) for i in tree.query(p)):
            skipped_outlines += 1; continue  # its building:parts describe it in 3D (OSM simple 3D buildings rule)
        parts.append((p, e['tags']))
for p, t in parts:
    if not BBOX_LL.contains(p.representative_point()): continue
    area = Polygon([xz(*c) for c in p.exterior.coords]).area
    if area < 4: continue
    h, mh = height_of(t, area)
    b = poly_out(p); b['y'] = [h, mh]
    c = colour_of(t)
    if c: b['c'] = c
    if t.get('name'): b['n'] = t['name']
    if t.get('building') == 'parking' or t.get('amenity') == 'parking' or t.get('parking') == 'multi-storey': b['g'] = 1  # a carpark: the 2D game lets you drive in and hide
    buildings.append(b)

# ---------------------------------------------------------------- roads (driving graph) and paths
DRIVE = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 5, 'living_street': 6,
         'road': 5, 'service': 6, 'motorway_link': 7, 'trunk_link': 7, 'primary_link': 7, 'secondary_link': 7, 'tertiary_link': 7}
WIDTH = [11, 11, 10, 9, 8, 7, 4.5, 6.5]  # by class, two-way unless marked oneway
PATHS = {'footway', 'pedestrian', 'cycleway', 'path', 'living_street'}


def drivable(t):
    k = t.get('highway')
    if k not in DRIVE or t.get('area') == 'yes': return False
    if t.get('tunnel') in ('yes', 'building_passage', 'covered') or t.get('covered') == 'yes' or (num(t.get('layer')) or 0) < 0: return False
    if k == 'service' and t.get('service') in ('parking_aisle', 'driveway', 'drive-through', 'emergency_access'): return False
    if t.get('access') in ('private', 'no') and k == 'service': return False
    return True


dways = []
for w in ways.values():
    t = w.get('tags', {})
    if not drivable(t) or any(n not in nodes for n in w['nodes']): continue
    ns = list(w['nodes'])
    ow = t.get('oneway'); one = ow in ('yes', '1', 'true') or t.get('highway') == 'motorway' or t.get('junction') in ('roundabout', 'circular')
    if ow == '-1': ns.reverse(); one = True
    if ow == 'no': one = False
    k = DRIVE[t['highway']]
    lanes = num(t.get('lanes'))
    wd = num(t.get('width'))
    if not wd: wd = lanes * 3.3 if lanes else (WIDTH[k] * (.7 if one else 1))
    dways.append({'n': ns, 'k': k, 'one': one, 'w': round(max(3.5, min(wd, 30)), 1), 'name': t.get('name', ''), 'br': t.get('bridge') == 'yes',
                  'ly': int(num(t.get('layer')) or 0), 'lanes': int(lanes or 0)})
use = {}
for d in dways:
    for i, n in enumerate(d['n']): use[n] = use.get(n, 0) + (2 if i in (0, len(d['n']) - 1) else 1)
junction = {n for n, c in use.items() if c >= 2}
gidx, gnodes, edges, names = {}, [], [], {}
inside = lambda lon, lat: any(w <= lon <= e and s <= lat <= n for s, w, n, e in BOXES)


def gnode(n):
    if n not in gidx:
        gidx[n] = len(gnodes); x, z = xz(*nodes[n]); gnodes.append([round(x * 10), round(z * 10)])
    return gidx[n]


for d in dways:
    ns, start = d['n'], 0
    for i in range(1, len(ns)):
        if ns[i] in junction or i == len(ns) - 1:
            seg = ns[start:i + 1]; start = i
            if not any(inside(*nodes[n]) for n in seg): continue
            pts = []
            for n in seg:
                x, z = xz(*nodes[n]); pts += [round(x * 10), round(z * 10)]
            nm = names.setdefault(d['name'], len(names)) if d['name'] else -1
            edges.append({'a': gnode(seg[0]), 'b': gnode(seg[-1]), 'p': pts, 'w': d['w'], 'k': d['k'], 'o': 1 if d['one'] else 0,
                          'n': nm, 'br': 1 if d['br'] else 0, 'l': d['ly'], 'ln': d['lanes']})
paths = []
for w in ways.values():
    t = w.get('tags', {})
    if t.get('highway') not in PATHS or drivable(t) or t.get('area') == 'yes' or t.get('tunnel') or t.get('indoor') == 'yes' or (num(t.get('layer')) or 0) < 0: continue
    c = ll_coords(w['id'])
    if not c or not any(inside(*q) for q in c): continue
    pts = []
    for lon, lat in c:
        x, z = xz(lon, lat); pts += [round(x * 10), round(z * 10)]
    paths.append({'p': pts, 'w': round(num(t.get('width')) or (4 if t['highway'] == 'pedestrian' else 2.4), 1), 'br': 1 if t.get('bridge') == 'yes' else 0})

# ---------------------------------------------------------------- water, sea (from coastline), green, plazas, decks
def tagged(pred):
    return [p for e in list(ways.values()) + rels if 'tags' in e and pred(e['tags']) for p in polys_of(e)]


water = tagged(lambda t: t.get('natural') == 'water' or t.get('waterway') == 'riverbank')
coast = [LineString(c) for c in (ll_coords(w['id']) for w in ways.values() if w.get('tags', {}).get('natural') == 'coastline') if c and len(c) > 1]
sea = []
if coast:
    merged = linemerge(unary_union(coast))
    lines = list(getattr(merged, 'geoms', [merged]))
    faces = list(polygonize(unary_union(lines + [BBOX_LL.boundary])))
    segs = [(l.coords[i], l.coords[i + 1]) for l in lines for i in range(len(l.coords) - 1)]
    for f in faces:
        if not BBOX_LL.buffer(1e-9).contains(f): continue
        p = f.representative_point()
        a, b = min(segs, key=lambda s: LineString(s).distance(p))
        cross = (b[0] - a[0]) * (p.y - a[1]) - (b[1] - a[1]) * (p.x - a[0])
        if cross < 0: sea.append(f)  # OSM coastline: land on the left, water on the right
green = tagged(lambda t: t.get('leisure') in ('park', 'garden', 'pitch', 'golf_course') or t.get('landuse') in ('grass', 'forest', 'recreation_ground', 'village_green')
               or t.get('natural') in ('wood', 'scrub', 'grassland'))
plaza = tagged(lambda t: t.get('highway') in ('pedestrian', 'footway') and t.get('area') == 'yes' and not t.get('layer', '').startswith('-'))
deck = tagged(lambda t: t.get('man_made') in ('bridge', 'pier'))

x0, z0 = xz(W, N); x1, z1 = xz(E, S)
data = {
    'src': '© OpenStreetMap contributors, ODbL 1.0', 'origin': [LAT0, LON0], 'k': [KX, KZ],
    'bounds': [round(x0 * 10), round(z0 * 10), round(x1 * 10), round(z1 * 10)],
    'buildings': buildings, 'nodes': gnodes, 'edges': edges, 'names': [n for n, _ in sorted(names.items(), key=lambda kv: kv[1])],
    'paths': paths, 'water': [poly_out(p) for p in clip(water) + sea], 'green': [poly_out(p) for p in clip(green)],
    'plaza': [poly_out(p) for p in clip(plaza)], 'deck': [poly_out(p) for p in clip(deck)],
}
json.dump(data, open(out, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print(json.dumps({'buildings': len(buildings), 'outlines_replaced_by_parts': skipped_outlines, 'graph_nodes': len(gnodes), 'edges': len(edges),
                  'names': len(names), 'paths': len(paths), 'water': len(data['water']), 'sea_faces': len(sea), 'green': len(data['green']),
                  'plaza': len(data['plaza']), 'deck': len(data['deck']), 'size_m': [round(x1 - x0), round(z1 - z0)]}))
