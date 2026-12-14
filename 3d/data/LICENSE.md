# Map data licence

`marina-cbd.json` is a database derived from OpenStreetMap data, © OpenStreetMap contributors.
It was downloaded through the Overpass API on 14 December 2026 and converted with `tools/osm_to_city.py`.

It is available under the Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/

You may copy, share, adapt and use this file, including commercially, as long as you credit
"© OpenStreetMap contributors" and share any database you derive from it under the ODbL too.
The game shows "Map data © OpenStreetMap contributors" on screen at all times.

To rebuild it: run the query in `tools/overpass-marina-cbd.txt` against an Overpass API server and save the
JSON answer, then run:

    python -E -P tools/osm_to_city.py <answer.json> 3d/data/marina-cbd.json 1.268 103.838 1.300 103.872

This licence covers this map data file only, not the game's code or art.
