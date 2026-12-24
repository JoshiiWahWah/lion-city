# Map data licence

`lion-city.json` is a database derived from OpenStreetMap data, © OpenStreetMap contributors.
It was cut from the BBBike Singapore extract (download.bbbike.org/osm/bbbike/Singapore/, OpenStreetMap data as of
12 December 2026) on 14 December 2026 and converted with `tools/pbf_to_overpass.py` and `tools/osm_to_city.py`.
It covers Toa Payoh, Novena, Orchard, Bugis, Little India, Geylang, Kallang, Marina Bay, the CBD and Chinatown
(latitude 1.266 to 1.342, longitude 103.826 to 103.894).

`outskirts.json` is a second database derived from the same extract, cut on 24 December 2026. It adds Clementi with
the road to it (latitude 1.3085 to 1.325, longitude 103.757 to 103.826) and the streets around Paya Lebar air base
(latitude 1.329 to 1.381, longitude 103.888 to 103.927). The inside of the air base is not taken from the map: the
game draws an invented one, with only the outline and the runway's line taken from OpenStreetMap.

`street.json` is a third database derived from the same extract, made on 24 December 2026. It holds street furniture and
small places: traffic lights, bus stops, benches, playgrounds, single trees, ERP gantries and car park lanes, for the
same areas as the two files above.

They are available under the Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/

You may copy, share, adapt and use these files, including commercially, as long as you credit
"© OpenStreetMap contributors" and share any database you derive from it under the ODbL too.
The game shows "Map data © OpenStreetMap contributors" on screen at all times.

To rebuild it from a Singapore .osm.pbf extract:

    python -E -P tools/pbf_to_overpass.py Singapore.osm.pbf city.json 1.266 103.826 1.342 103.894
    python -E -P tools/osm_to_city.py city.json 3d/data/lion-city.json 1.266 103.826 1.342 103.894

and for the outskirts:

    python -E -P tools/pbf_to_overpass.py Singapore.osm.pbf wide.json 1.264 103.754 1.384 103.930
    python -E -P tools/osm_to_city.py wide.json west.json 1.3085 103.757 1.325 103.826 --origin 1.304 103.86
    python -E -P tools/osm_to_city.py wide.json east.json 1.342 103.888 1.381 103.927 1.329 103.894 1.342 103.912 --origin 1.304 103.86
    python -E -P tools/join_outskirts.py 3d/data/lion-city.json west.json east.json 3d/data/outskirts.json

and for the street furniture (`big.json` is a cut of the whole area made with `tools/pbf_to_overpass.py`):

    python -I tools/street_things.py Singapore.osm.pbf big.json 3d/data/lion-city.json 3d/data/outskirts.json 3d/data/street.json

`tools/overpass-lion-city.txt` is the equivalent Overpass API query, for anyone with access to an Overpass server.

This licence covers these map data files only, not the game's code or art.

# The people

`people.bin` holds the bodies, clothes, hair and shoes of the people in the 3D game. The bodies start from the base mesh
and the shape targets of MakeHuman (github.com/makehumancommunity/makehuman, commit
a8bc2d54ff0ac92e78ff71431b1023eda42bf482), which its authors released under CC0 1.0:
https://creativecommons.org/publicdomain/zero/1.0/. Clothes, hair, shoes, bags and glasses were made for this game by
`tools/make_people.py`; no MakeHuman clothes, hair, skins or program code are used. This file is not part of the map
database above and the ODbL does not apply to it.

To rebuild it from a folder with MakeHuman's own files:

    python -I tools/make_people.py makehuman-folder 3d/data/people.bin
