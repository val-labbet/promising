# promising

A small system for prototyping web services from yaml. Pages, menus, test persons and components are yaml files; the system turns them into a living page in the browser. No framework, no build step, no `innerHTML`.

promising is the successor to promisi. The system is generic. Our implementation, *minasidor* for elections, lives in `site/`.

```
system/    the engine, knows nothing about elections
private/   the backend's code, keys and log; closed to the web
site/      our implementation: pages, structures, persons, look
docs/      how it works, with examples
```

## Run it

Serve the folder with any web server. With MAMP:

```
ln -s ~/val-labbet/promising /Applications/MAMP/htdocs/promising
```

- the site: http://localhost:8888/promising/site/
- the tests: http://localhost:8888/promising/system/test/ (the map's among them, `system/test/map-tests.js`)
- the same tests without a browser, and the map and its legend on the site's own data, in JavaScriptCore, from this folder:
  `jsc system/test/jsc/run.js` and `jsc system/test/jsc/scenarios.js` (`system/test/jsc/dom.js` is the least of a dom they need; nothing is drawn or laid out)

The backend needs `private/config.json`, which is not in git: copy `private/config.example.json` and make a key (see [docs/backend.md](docs/backend.md)). Without it the site still works, but the console shows a 500 from `api.php`.

To save changes, add a key from `private/config.json` once: `site/?key=…` (see [docs/backend.md](docs/backend.md)).

## A page

`site/pages/start.yaml`:

```yaml
- p:
  - text: Hej {provided.user.namn.fnamn}!
- if:
  - provided.user.rösträtt.rd:
    - block-link:
      - href: page:rösträtt
      - text: Du får rösta i riksdagsvalet.
```

The h1 comes from the page's title in the structure, the link's title and icon too.

## How it fits together

```
site/index.html           loads system/*.js, then site.js
site/site.js              adds election values to the model, calls Promising.start()
site/meta/model.yaml      start values for the model
site/meta/structures.yaml the menus: which pages, in what order, titles, icons, colours
site/meta/components.yaml reusable pieces, including the layout around every page
site/meta/persons.yaml    test persons to log in as
site/meta/axioms.yaml     statements that are true or false, e.g. "postal voting is open"
site/meta/dimensions.yaml points of view that are switched on and off
site/meta/links.yaml      saved states: links to a page as a person, at a time
site/meta/data.yaml       the data: files in data/, shared files, services
site/pages/*.yaml         one file per page
site/data/                the site's data: vallokaler.json, shared files like incidenter.yaml
```

Every change goes through `Promising.set(path, value)`, which works out the axioms and dimensions again and redraws the page from the model.

The ⚙ in the foot opens the panel. There you edit text and yaml in place, see the variables, switch test person, dimensions and structure, see the axioms, move the point in time and change the model.

## Docs

- [docs/yaml.md](docs/yaml.md): the page format and the canonical yaml rules
- [docs/site.md](docs/site.md): the model, the meta files and how to make a site of your own
- [docs/axioms.md](docs/axioms.md): true or false about the model, by condition or time
- [docs/dimensions.md](docs/dimensions.md): roles, layers and the dev tools
- [docs/meta.md](docs/meta.md): the meta files as pages you can browse and edit
- [docs/data.md](docs/data.md): the data the site has, in meta/data.yaml
- [docs/map.md](docs/map.md): a map of areas to go into, and points
- [docs/filter.md](docs/filter.md): what one wants to see, the same on every page
- [docs/backend.md](docs/backend.md): saving, keys, working together, shared files
- [docs/services.md](docs/services.md): pretend services in site.js, called from forms

## Libraries

`system/lib/hetmule.js` is a copy of `val-labbet/hetmule`. Change it there, with tests, and copy it in again. `system/lib/js-yaml.min.js` is js-yaml 4.1.0. `system/lib/leaflet/` is Leaflet 2.0.0-beta.6 (`leaflet-global.js`, `leaflet.css` and its licence from the npm package), used by the map; the last line of `leaflet-global.js`, which points to a source map that is not here, is taken away.
