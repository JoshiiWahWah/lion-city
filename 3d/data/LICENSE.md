# Map data licence

`lion-city.json` is a database derived from OpenStreetMap data, © OpenStreetMap contributors.
It was cut from the BBBike Singapore extract (download.bbbike.org/osm/bbbike/Singapore/, OpenStreetMap data as of
12 December 2026) on 14 December 2026 and converted with `tools/pbf_to_overpass.py` and `tools/osm_to_city.py`.
It covers Toa Payoh, Novena, Orchard, Bugis, Little India, Geylang, Kallang, Marina Bay, the CBD and Chinatown
(latitude 1.266 to 1.342, longitude 103.826 to 103.894).

It is available under the Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/

You may copy, share, adapt and use this file, including commercially, as long as you credit
"© OpenStreetMap contributors" and share any database you derive from it under the ODbL too.
The game shows "Map data © OpenStreetMap contributors" on screen at all times.

To rebuild it from a Singapore .osm.pbf extract:

    python -E -P tools/pbf_to_overpass.py Singapore.osm.pbf city.json 1.266 103.826 1.342 103.894
    python -E -P tools/osm_to_city.py city.json 3d/data/lion-city.json 1.266 103.826 1.342 103.894

`tools/overpass-lion-city.txt` is the equivalent Overpass API query, for anyone with access to an Overpass server.

This licence covers this map data file only, not the game's code or art.
