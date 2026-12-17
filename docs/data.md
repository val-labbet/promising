# Data

`meta/data.yaml` says what data the site has: lists in `data/`, shared files everyone adds to, and services. Each is a `source` with an id, and pages name it by that id. `?page=meta/data` shows them all, with where they are used.

```yaml
- source:
  - id: vallokaler
  - title: Vallokaler
  - about: En vallokal för varje valdistrikt, där man röstar på valdagen.
  - file: vallokaler.json
  - key: LÄNSKOD, KOMMUNKOD, VALDISTRIKTKOD
  - point: LATITUD, LONGITUD
  - areas:
    - län: LÄNSKOD
    - kommuner: LÄNSKOD, KOMMUNKOD
    - valdistrikt: LÄNSKOD, KOMMUNKOD, VALDISTRIKTKOD
- source:
  - id: incidenter
  - file: incidenter.yaml
  - shared: true
- source:
  - id: folkbokföring
  - service: true
```

| | |
|---|---|
| `id` | what pages call it: `in: vallokaler`, `store: incidenter`, `call: folkbokföring` |
| `title`, `about` | shown on `meta/data` |
| `file` | the file in `data/` |
| `key` | the fields that tell one item from another; `find` uses it when it has no `key:` of its own |
| `name` | the field that is an item's name, e.g. on a map |
| `point` | the fields with latitude and longitude, for a map ([map.md](map.md)) |
| `areas` | which area of each map layer an item is in, by its fields, joined: `- kommuner: LÄNSKOD, KOMMUNKOD` gives `1082`. A point then belongs to its area also outside it, and is counted in it in the map's legend ([map.md](map.md)) |
| `area` | the file is GeoJSON with areas, for a map; a file named with `{…}` is one file per value: `geo/valdistrikt/{Kommunkod}.geojson`. The map layers are made by `../valgeografi` |
| `shared` | a file everyone adds entries to, see [backend.md](backend.md) |
| `service` | a function in `site.js`, see [services.md](services.md) |
| `requires` | a condition, as in `if`; `meta/data` shows whether it holds now (it is not enforced yet) |

Anything else is shown as it is.

## Using a source

```yaml
- find:
  - in: vallokaler
  - value: '{asked.valdistrikt}'
  - as: vallokal
```

`in:` takes a source's id or a file in `data/` as it is (`in: vallokaler.json`), so a list can be tried out before it is described. `search` and `group` take the same.

## meta/data

Every source with:

- its file and how many rows it has,
- its key and point,
- whether the backend can save it,
- whether `requires` holds,
- the pages that use it.

A service also shows its latest calls: when, what was sent and what came back. After the sources comes what is used but not described: a service in `site.js` or a json file in a page that `data.yaml` does not name.

## Loading

A json file is loaded once, whoever asks for it: the table and the map on the vallokaler page share `vallokaler.json`. The map layers are loaded when the map needs them, a valdistrikt file when one goes into its kommun. `site/data/.htaccess` gives `.geojson` its type and packs json on the way when the server has `mod_deflate` (`vallokaler.json` is 4.4 MB, packed 0.3 MB). In MAMP it is off: remove the `#` before `LoadModule deflate_module` in `/Applications/MAMP/conf/apache/httpd.conf` and restart.

Nothing is kept by the browser without asking: `.htaccess` at the top (and `site/data/.htaccess`) sends `Cache-Control: no-cache`, so every file is asked for again and answered `304` when it has not changed. Without it a browser may run an old `map.js` or read an old page for a while after they have changed.
