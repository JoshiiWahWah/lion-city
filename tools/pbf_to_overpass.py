"""Cut a box out of an OpenStreetMap .osm.pbf extract and write it as Overpass-style JSON for osm_to_city.py.

usage: python -E -P tools/pbf_to_overpass.py <extract.osm.pbf> <out.json> <south> <west> <north> <east>
needs: pyosmium (pip install --user osmium)

Keeps the same features as tools/overpass-lion-city.txt (buildings, roads and paths, water, coastline, green space,
bridges, piers, railways), so the result is what that query returns. A way is kept when its bounding box touches the
box; osm_to_city.py clips everything to the box afterwards. The Lion City map came from the BBBike Singapore extract
(download.bbbike.org/osm/bbbike/Singapore/), OpenStreetMap data under the ODbL.
"""
import json, sys
import osmium

src, out, S, W, N, E = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:7])

WAY_KEEP = {'natural': {'water', 'coastline', 'wood', 'scrub', 'grassland'}, 'leisure': {'park', 'garden', 'pitch', 'golf_course', 'stadium'},
            'landuse': {'grass', 'forest', 'recreation_ground', 'village_green', 'construction'}, 'man_made': {'bridge', 'pier'},
            'railway': {'subway', 'light_rail', 'rail'}}


def way_wanted(t):
    return 'building' in t or 'building:part' in t or 'highway' in t or any(t.get(k) in v for k, v in WAY_KEEP.items())


def rel_wanted(t):
    return 'building' in t or 'building:part' in t or t.get('natural') == 'water' or t.get('leisure') in ('park', 'garden')


class Rels(osmium.SimpleHandler):  # pass 1: the relations we want, and which ways they are made of
    def __init__(self):
        super().__init__(); self.rels = []; self.members = set()

    def relation(self, r):
        t = {k: v for k, v in r.tags}
        if not rel_wanted(t): return
        mem = [{'type': m.type == 'w' and 'way' or m.type == 'n' and 'node' or 'relation', 'ref': m.ref, 'role': m.role} for m in r.members]
        self.rels.append({'type': 'relation', 'id': r.id, 'members': mem, 'tags': t})
        self.members.update(m['ref'] for m in mem if m['type'] == 'way')


class Ways(osmium.SimpleHandler):  # pass 2: wanted ways that touch the box, plus every relation member way
    def __init__(self, members):
        super().__init__(); self.members = members; self.ways = {}; self.nodes = {}; self.touch = set()

    def way(self, w):
        t = {k: v for k, v in w.tags}
        member = w.id in self.members
        if not member and not way_wanted(t): return
        try: pts = [(n.ref, n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError: return
        if not pts: return
        lons = [p[1] for p in pts]; lats = [p[2] for p in pts]
        hits = min(lons) <= E and max(lons) >= W and min(lats) <= N and max(lats) >= S
        if hits: self.touch.add(w.id)
        if not hits and not member: return
        self.ways[w.id] = {'type': 'way', 'id': w.id, 'nodes': [p[0] for p in pts], 'tags': t, '_member_only': member and not way_wanted(t)}
        for ref, lon, lat in pts: self.nodes[ref] = (lat, lon)


r = Rels(); r.apply_file(src)
w = Ways(r.members); w.apply_file(src, locations=True)
rels = [x for x in r.rels if any(m['type'] == 'way' and m['ref'] in w.touch for m in x['members'])]
used = {m['ref'] for x in rels for m in x['members'] if m['type'] == 'way'}
ways = [v for k, v in w.ways.items() if (k in w.touch and not v['_member_only']) or k in used]
for v in ways: v.pop('_member_only')
node_ids = {n for v in ways for n in v['nodes']}
el = [{'type': 'node', 'id': n, 'lat': w.nodes[n][0], 'lon': w.nodes[n][1]} for n in node_ids] + ways + rels
json.dump({'elements': el}, open(out, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print(f'{len(node_ids)} nodes, {len(ways)} ways, {len(rels)} relations -> {out}')
