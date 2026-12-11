# The map

`- map:` draws areas one goes into, a level at a time, and points on them, on a background map. The areas and points are sources in `meta/data.yaml` (see [data.md](data.md)). [Leaflet](https://leafletjs.com) 2.0.0-beta.6 draws it, from `system/lib/leaflet/`.

```yaml
- map:
  - at: asked.karta
  - layers: län, kommuner, kommunvalkretsar, valdistrikt
  - points: vallokaler
  - all: Sverige
  - search: Sök område
  - fullscreen: true
```

| | |
|---|---|
| `layers` | sources with `area: true`, the outermost first |
| `points` | sources with `point:`, the layer at the bottom: always shown, each can be switched off under the map |
| `at` | where what is chosen is kept: `{ län: '10', kommuner: '1080' }`; `ui.map.<id>` without it |
| `all` | the name of the top in the trail above the map (*All*) |
| `search` | a field that finds areas of every layer, and points, by name; its text is the placeholder |
| `fullscreen` | a button for the browser's full screen: the map from edge to edge, the trail, search and the rest on top of it |
| `height` | `60vh` without it; `fill`: down to the bottom of the window |
| `trail` | `false`: no trail above the map; none either with an `aside` |
| `aside` | drawn on the map at the left, scrolled on its own, e.g. a table; see below |
| `open`, `by` | follow a table's open rows instead of `at`; see below |
| `tiles` | the background, as tiles: `https://tile.openstreetmap.org/{z}/{x}/{y}.png` without it, `none` for none |
| `attribution` | who made the background, shown in a corner (`© OpenStreetMap` for the default); written as text |
| `id` | needed only with more than one map on a page |

## Going in

- **Into an area:** clicking an area goes into it. The map glides there and shows the areas of the next layer that lie in it.
- **Which areas lie in it:** a feature of the next layer whose property named by the chosen layer's `key` has the chosen area's id. A kommun lies in län `10` when its `Länskod` is `10`.
- **One file per area:** a file named with `{…}` is filled from the chosen area: `geo/valdistrikt/{Kommunkod}.geojson`.
- **Levels passed over:** a layer the area is not divided into is passed over. A kommun without kommunvalkretsar goes straight to its valdistrikt.
- **Going out:** the trail above the map goes back out.
- **Sideways:** the areas next to the way in stay, shaded. In a kommun one sees the other kommuner of its län and the other län, not their kommuner, and clicking one goes there. The area one is in has a white edge with a shadow; a chosen area of the last layer is lit up among its shaded neighbours.
- **Names:** each source's `name:` is the property shown as the area's name.
- **Never past the world:** one cannot zoom out further than the world fills the frame, nor move past its edges.
- **Moving freely:** drag to move the map, scroll or use + and − to zoom. A tooltip gives an area's or a point's name. The wheel zooms smoothly around the pointer, the way a click flies to an area; the map is drawn anew, and points grouped anew, only when it stops (Leaflet's own wheel zoom draws everything for every turn of the wheel).
- **One element:** the map keeps its element, and Leaflet's map in it, from one draw to the next. Moving it and typing in its search do not draw the page again. Leaflet is given what to show after each draw (`Promising.drawn`), when the element is on the page and has a size.

## Points

- **Far out, dots:** until one is in the last layer (a kommun with its valdistrikt) or zoomed in close, the points are dots of a pixel or two, not to click; the areas are.
- **Bright or shaded:** the points in the area one is in are bright, the others shaded. At the top all are bright.
- **Which area a point is in:** what its source's `areas:` in `meta/data.yaml` says, by its fields (a vallokal belongs to its valdistrikt also when it lies outside it); without `areas:`, the areas whose outline it is inside. See [data.md](data.md).
- **The last layer:** a chosen valdistrikt and its vallokal are lit up, and the map shows both.
- **Going to a point:** clicking one goes into the areas it is in, all the way down, marks it and shows a few hundred metres around it. It is kept in the address too, under the source's id (`karta.vallokaler=10/80/0903`, its `key:` joined by `/`).
- **Points on each other:** points closer than about 26 pixels become one circle with how many they are. Clicking it zooms in, or, when they are all at the same place (one school for three valdistrikt), goes to it. A tooltip lists the names.

## Search

What is typed is looked for in the names of every layer and of the points: first what lies in the area one is in, then the rest, shaded. Choosing one goes there, from wherever one is. A layer with one file per area (valdistrikt) is searched in the files loaded so far. Enter takes the first, Escape empties the field.

## While waiting

A file on its way, or the areas of a point clicked, show a spinner on the map, if it takes a while (the builtin `- spinner:`, see [yaml.md](yaml.md)).

## With a table

A map can follow a table (`funneling-table` or `group`) instead of keeping its own place, and show it on itself:

```yaml
- map:
  - layers: län, kommuner, valdistrikt
  - points: vallokaler
  - open: asked.öppen
  - by: LÄN, KOMMUN
  - height: fill
  - aside:
    - funneling-table:
      - in: vallokaler
      - by: LÄN, KOMMUN
      - key: LÄNSKOD, KOMMUNKOD, VALDISTRIKTKOD
      - open: asked.öppen
      - …
```

- **One place for both:** the map reads and writes the table's open rows (`open`, the same as the table's). Opening Blekinge län in the table goes to Blekinge on the map; clicking Karlshamn on the map opens it in the table.
- **Rows and layers:** each field in `by` is a layer, in order (LÄN is län, KOMMUN is kommuner), and the layer after them is the items': a valdistrikt opens its vallokal, `open.item` its key joined by `/` (`10/82/0512`). The table marks that row and the map lights up the valdistrikt and the vallokal.
- **Names and codes:** the table opens rows by name (`Blekinge län`), the map by code (`10`). The point source's `areas:` in `meta/data.yaml` joins them: which fields of an item make the id of its area in each layer.
- **What is missing:** an area no item is in (a valdistrikt without a vallokal in the list) cannot be opened from the map, and an item whose area is not among the map's (the vallokaler are from 2022, the valdistrikt from 2026: 267 of 6264) is shown as a point only.
- **The aside:** drawn on the map at the left, as high as the map, scrolled on its own. The map shows what it goes to beside it, not under it, and the row chosen is scrolled into sight. With an aside there is no trail: the table is the way back out.
- **Down to the bottom:** `height: fill` makes the map reach the bottom of the window, so the page ends with it.

## A place on the map in the address

With `at: asked.karta`, and `karta` declared on the page in the structure, the place is in the address. A link can go straight there, and the back button goes back out:

```yaml
- structure:
  - href: karta
  - title: Karta
  - asked:
    - karta
```

`?page=karta&karta.län=10&karta.kommuner=1080`

The map can start where the filter says, see [filter.md](filter.md):

```yaml
  - asked:
    - karta
    - karta.län: filter.län
    - karta.kommuner: filter.kommun
```

## The layers

The map layers in `site/data/geo/` are made by `../valgeografi` from the valdistrikt of the whole country: rike, län, regioner, riksdagsvalkretsar, kommuner, regionvalkretsar, kommunvalkretsar and valdistrikt per kommun. The areas reach out over the water, as the valdistrikt do, so they are drawn half see-through over the background.

## The background

The tiles are fetched by the browser from the server in `tiles`. The default is OpenStreetMap's own, which is fine for trying things out but asks heavy users to find another server (its tile usage policy). Others are given the same way, e.g. `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png`, a lighter one that lets coloured areas stand out.
