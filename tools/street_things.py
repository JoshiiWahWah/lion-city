"""Makes 3d/data/street.json: what stands along the streets of the 3D map (traffic lights, crossings, bus stops, benches,
playgrounds, road-pricing gantries, single trees) at its real place, and the lanes of the open-air car parks.

usage: python -I tools/street_things.py <extract.osm.pbf> <wide.json> <3d/data/lion-city.json> <3d/data/outskirts.json> <3d/data/street.json>
needs: pyosmium, shapely (pip install --user osmium shapely)

wide.json comes from tools/pbf_to_overpass.py, cut from the same extract as the two map files (see 3d/data/LICENSE.md).
Output is derived from OpenStreetMap, so it is under the ODbL. Coordinates are the maps' own: x east, z south, decimetres.
"""
import json, site, sys; sys.path.append(site.getusersitepackages())
import osmium
from shapely.geometry import LineString, Polygon
from shapely.strtree import STRtree

pbf, wide, main, more, out = sys.argv[1:6]
load = lambda f: json.load(open(f, encoding='utf-8'))
A, B = load(main), load(more); LAT0, LON0 = A['origin']; KX, KZ = A['k']; ZONES = B['zones']
dm = lambda lon, lat: (round((lon - LON0) * KX * 10), round(-(lat - LAT0) * KZ * 10))
inside = lambda x, z: any(a <= x <= c and b <= z <= d for a, b, c, d in ZONES)

R = {k: [] for k in ('lights', 'cross', 'stops', 'bench', 'play', 'gantry', 'tree')}


class Nodes(osmium.SimpleHandler):
    def node(self, n):
        t = n.tags
        if not len(t): return
        x, z = dm(n.location.lon, n.location.lat)
        if not inside(x, z): return
        h, a = t.get('highway'), t.get('amenity')
        if h == 'traffic_signals': R['lights'] += [x, z]
        elif h == 'crossing':
            c = t.get('crossing'); k = 1 if c == 'traffic_signals' else 0 if c in ('zebra', 'marked', 'uncontrolled') else None
            if k is not None: R['cross'] += [x, z, k]
        elif h == 'bus_stop': R['stops'].append([x, z, (t.get('ref') or t.get('asset_ref') or '')[:5], (t.get('name') or '')[:26]])
        elif h == 'toll_gantry': R['gantry'] += [x, z]
        elif a == 'bench': R['bench'] += [x, z]
        elif t.get('leisure') == 'playground': R['play'] += [x, z]
        elif t.get('natural') == 'tree': R['tree'] += [x, z]


Nodes().apply_file(pbf)
el = load(wide)['elements']; at = {e['id']: dm(e['lon'], e['lat']) for e in el if e['type'] == 'node'}
solid = [Polygon(list(zip(b['p'][::2], b['p'][1::2]))).buffer(0) for b in A['buildings'] + B['buildings'] if b['y'][1] <= 2.5]; tree = STRtree(solid)
R['lanes'] = []
for e in el:
    if e['type'] != 'way': continue
    t = e['tags']; p = [at[n] for n in e['nodes'] if n in at]
    if t.get('leisure') == 'playground' and len(p) > 3:
        c = Polygon(p).centroid
        if inside(c.x, c.y): R['play'] += [round(c.x), round(c.y)]
    if t.get('service') != 'parking_aisle' or len(p) < 2: continue
    if t.get('tunnel') or t.get('covered') == 'yes' or t.get('indoor') == 'yes' or t.get('layer', '0') != '0' or 'level' in t: continue  # basements and multi-storeys
    g = LineString(p).simplify(4); m = g.interpolate(.5, normalized=True)
    if g.length < 80 or not all(inside(x, z) for x, z in g.coords) or any(solid[i].contains(m) for i in tree.query(m)): continue
    R['lanes'].append([round(v) for q in g.coords for v in q])
R = {'src': A['src'], 'origin': A['origin'], **R}
json.dump(R, open(out, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print({k: len(v) for k, v in R.items() if isinstance(v, list)})
