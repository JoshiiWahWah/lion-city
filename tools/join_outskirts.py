"""Makes 3d/data/outskirts.json: Clementi and the Paya Lebar air base area, to go with 3d/data/lion-city.json.

usage: python -E -P tools/join_outskirts.py <3d/data/lion-city.json> <west.json> <east.json> <3d/data/outskirts.json>
needs: shapely (pip install --user shapely)

west.json and east.json come from tools/osm_to_city.py, cut from the same extract as lion-city.json and with its --origin
(see 3d/data/LICENSE.md). The add-on keeps that file as it is (the 2D game reads it too) and numbers its own street corners
and names after it; `cut` lists the streets of lion-city.json that gain a junction where the new ones join.
To keep it light, sheds are left out and each terrace row becomes one building. The inside of the air base is left out on
purpose: the game draws its own simple one (3d/js/airbase.js) on the real outline and runway line.
"""
import json, sys
from collections import defaultdict
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

base, west, east = (json.load(open(f, encoding='utf-8')) for f in sys.argv[1:4])
LAT0, LON0 = base['origin']; KX, KZ = base['k']
assert west['origin'] == base['origin'] == east['origin'] and west['k'] == base['k'] == east['k'], 'use --origin'
dm = lambda lat, lon: [round((lon - LON0) * KX * 10), round(-(lat - LAT0) * KZ * 10)]
# the air base's mapped outline, simplified to about 60 m, and the two ends of its runway (lat, lon)
FENCE = [dm(b, a) for a, b in [(103.90606, 1.36278), (103.90363, 1.35693), (103.90176, 1.35623), (103.89852, 1.34811), (103.89943, 1.34326), (103.89845, 1.34055),
         (103.90198, 1.33895), (103.90293, 1.341), (103.90843, 1.34105), (103.9129, 1.34456), (103.91621, 1.34689), (103.92504, 1.36771), (103.92014, 1.37297),
         (103.91874, 1.37937), (103.91717, 1.37984), (103.91443, 1.37798), (103.90892, 1.36476)]]
RUNWAY = [dm(1.34466, 103.90282), dm(1.37616, 103.91621)]
AIR = Polygon(FENCE)

pairs = lambda f: [(f[i], f[i + 1]) for i in range(0, len(f), 2)]
flat = lambda c: [v for p in c for v in p]
ring = lambda c: [round(v) for p in list(c)[:-1] for v in p]
seg = lambda a, b: (a, b) if a <= b else (b, a)

nodes, at = [], {}
for i, n in enumerate(base['nodes']): at.setdefault(tuple(n), i)
names, nidx = [], {n: i for i, n in enumerate(base['names'])}
N0, M0 = len(base['nodes']), len(base['names'])
own = {}  # corners new to the map: (file, its index) -> number


def name(s):
    if s not in nidx: nidx[s] = M0 + len(names); names.append(s)
    return nidx[s]


def corner(p):
    if p not in at: at[p] = N0 + len(nodes); nodes.append(list(p))
    return at[p]


have = defaultdict(set)
for i, e in enumerate(base['edges']):
    q = pairs(e['p'])
    for a, b in zip(q, q[1:]): have[seg(a, b)].add(i)
edges, split, seen, mixed = [], defaultdict(set), set(), 0
for k, src in enumerate((west, east)):
    for e in src['edges']:
        q = pairs(e['p']); hit = [have.get(seg(a, b), set()) for a, b in zip(q, q[1:])]
        shared = set.intersection(*hit) if hit else set()
        if shared:  # already in the old map: only its ends matter, where they fall inside an old street
            for i in shared:
                for p in (q[0], q[-1]):
                    if p in pairs(base['edges'][i]['p'])[1:-1]: split[i].add(p)
            continue
        if any(hit): mixed += 1
        if tuple(e['p']) in seen or AIR.buffer(-100).intersects(LineString(q)): continue
        seen.add(tuple(e['p']))
        def end(j, p):
            if p in at and at[p] < N0: return at[p]
            if (k, j) not in own: own[k, j] = at.get(p) if p in at else corner(p)
            return own[k, j]
        edges.append({**e, 'a': end(e['a'], q[0]), 'b': end(e['b'], q[-1]), 'n': name(src['names'][e['n']]) if e['n'] >= 0 else -1})
cut = {}
for i, marks in split.items():
    e = base['edges'][i]; q = pairs(e['p']); parts, run = [], [q[0]]
    for p in q[1:]:
        run.append(p)
        if p in marks and p is not q[-1]: parts.append(run); run = [p]
    parts.append(run); parts = [r for r in parts if len(r) > 1]
    ends = [e['a']] + [corner(r[-1]) for r in parts[:-1]] + [e['b']]
    cut[i] = {'p': flat(parts[0]), 'b': ends[1]}
    for j, r in enumerate(parts[1:], 1): edges.append({**e, 'p': flat(r), 'a': ends[j], 'b': ends[j + 1]})

# buildings: no sheds, terrace rows joined, nothing inside the air base
old = {tuple(b['p']) for b in base['buildings']}
big, small = [], []
for b in west['buildings'] + east['buildings']:
    if tuple(b['p']) in old: continue
    old.add(tuple(b['p'])); p = Polygon(pairs(b['p']), [pairs(h) for h in b.get('h', [])])
    if not p.is_valid: p = p.buffer(0)
    if p.is_empty or AIR.buffer(-50).contains(p.representative_point()) or p.area < 4500: continue  # 45 m2 (the map is in decimetres)
    (small if p.area < 40000 and b['y'][0] <= 14 and b['y'][1] == 0 and not b.get('g') else big).append((p, b))
rows = unary_union([p.buffer(6, join_style=2) for p, _ in small]).buffer(-6, join_style=2)
tree = STRtree([p for p, _ in small]); out = [b for _, b in big]
for g in getattr(rows, 'geoms', [rows]):
    g = g.simplify(5)
    if g.is_empty or g.geom_type != 'Polygon': continue
    inside = [small[i][1] for i in tree.query(g) if g.buffer(3).contains(small[i][0].representative_point())]
    if not inside: continue
    hs = sorted(b['y'][0] for b in inside); b = {'p': ring(g.exterior.coords), 'y': [hs[len(hs) // 2], 0]}
    if g.interiors: b['h'] = [ring(i.coords) for i in g.interiors if Polygon(i).area > 3000] or None
    if b.get('h', 1) is None: del b['h']
    col = next((x['c'] for x in inside if x.get('c')), None)
    if col: b['c'] = col
    out.append(b)

oldp = {tuple(p['p']) for p in base['paths']}; paths = []
for p in west['paths'] + east['paths']:
    if tuple(p['p']) in oldp or AIR.intersects(LineString(pairs(p['p']))): continue
    oldp.add(tuple(p['p'])); paths.append(p)
def areas(k):
    return [p for p in west[k] + east[k] if not AIR.contains(Polygon(pairs(p['p'])).representative_point())]
zone = lambda s, w, n, e: [*dm(n, w), *dm(s, e)]
# where you can go: the old map and the new areas, each reaching 20 m into its neighbour (left, top, right, bottom)
Z = [base['bounds'], zone(1.3085, 103.757, 1.325, 103.82618), zone(1.34182, 103.888, 1.381, 103.927), zone(1.329, 103.89382, 1.3422, 103.912)]
data = {'src': base['src'], 'origin': base['origin'], 'bounds': [min(z[0] for z in Z), min(z[1] for z in Z), max(z[2] for z in Z), max(z[3] for z in Z)], 'zones': Z,
        'after': [N0, M0, len(base['edges'])], 'cut': cut, 'nodes': nodes, 'names': names, 'edges': edges, 'buildings': out, 'paths': paths,
        'water': areas('water'), 'green': areas('green'), 'plaza': areas('plaza'), 'deck': areas('deck'), 'air': {'fence': flat(FENCE), 'runway': flat(RUNWAY)}}
json.dump(data, open(sys.argv[4], 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print({k: len(v) for k, v in data.items() if isinstance(v, (list, dict))}, 'mixed', mixed, 'small', len(small), 'big', len(big))
