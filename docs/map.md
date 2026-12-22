# The map

`- map:` draws areas one goes into, a level at a time, and points on them, on a background map, with a table of the same areas beside it: its legend. The areas and points are sources in `meta/data.yaml` (see [data.md](data.md)). [Leaflet](https://leafletjs.com) 2.0.0-beta.6 draws it, from `system/lib/leaflet/`.

```yaml
- map:
  - at: asked.karta
  - layers: rike, län, kommuner, valdistrikt
  - points: vallokaler
  - all: Hela landet
  - legend: true
  - search: asked.sök
  - placeholder: Sök område eller vallokal
  - search-min: 3
  - item-page: vallokal-uppgifter
  - item-param: valdistrikt
  - item-info:
    - ADRESS2: Adress
    - ÖPPETTID: Öppet
  - item-link: Mer om vallokalen
  - home:
    - län: asked.filter.län
    - kommuner: asked.filter.kommun
  - home-until: asked.filter.fokus
  - around: asked.filter.utanför
  - fullscreen: true
  - height: fill
```

It is the same on any page: the parameters say what it shows, and nothing else is needed.

| | |
|---|---|
| `layers` | sources with `area: true`, the outermost first. One with a single area (`rike`) is the whole, marked from the start |
| `points` | sources with `point:`, the layer at the bottom: always shown, each can be switched off under the map |
| `by`, `by-title` | instead of `layers`: an area for each value of a field of the first point source (`by: LAND`), with no outline: the map goes to the box around its points. Several fields, a level each (`by: VÄRLDSDEL, LAND`), each value within the one above it. `by-title` names the levels (`Länder`) |
| `cluster` | `false`: points close to each other lie on each other; without it they become one, with how many they are |
| `point-rows` | `true`: in the legend, the points of a marked area of the last layer are rows of their own, a level below it, and a point chosen is marked instead of its area, in the white box, telling about itself right below its name, and glides to the top (röstningslokaler in a kommun); without it they are in the area's row, as a tab beside its name (a vallokal beside its valdistrikt) |
| `switch`, `at-first`, `fixed` | the layers and points can be switched on and off under the map, kept where `switch` says (`asked.lager`, comma separated); `at-first` those on at first, `fixed` those always on. See below |
| `switch-title`, `tiles-id`, `tiles-title` | what the switches are called (`Lager`): folded away under it, with how many are on (`Lager · 7/11`); and the background's switch, kept with the others under its id (`bakgrund`), with its name (`Bakgrundskarta`) |
| `at` | where what is marked is kept: `{ län: '10', kommuner: '1080' }`; `ui.map.<id>` without it |
| `all` | the name of the top: the legend's first row and the trail's first step (*All*) |
| `legend` | `true`: the table of the areas, on the map at the left, scrolled on its own; see below |
| `search` | where the text of a search field is kept (`asked.sök`); the field filters the legend and the map. None without it |
| `placeholder` | the field's text while it is empty |
| `search-outside`, `search-more` | what does not hold what was typed: `solo`, `spotlight`, `beacon` (where it is in the model), and the text of the row that opens the hidden ones; see Search |
| `search-min`, `search-hint` | how many letters before it searches (1), and what it says until then: `Skriv {n} tecken till`. Enter searches anyway |
| `item-page`, `item-param` | a point's page, linked from its row in the legend, with its key (`?valdistrikt=10/82/0512`) |
| `item-info`, `item-link` | what the row of a point chosen tells: its fields, each with a label (`- ADRESS2: Adress`), and the text of the link to its page |
| `home` | one's own area of each layer, where it is in the model: `- län: asked.filter.län`. Its rows have a ★ |
| `home-until` | down to which layer one's own areas go, where that is in the model (`asked.filter.fokus`: `län`, `kommuner`; another value, `av`: none) |
| `around` | how much one sees around the innermost of one's own areas, where that is in the model (`asked.filter.utanför`); see below |
| `legend-if`, `map-if`, `search-if` | whether the legend, the map and the field are shown, as an `if:` says it: `asked.visa in (karta)`. Shown without them |
| `fullscreen` | a button for the browser's full screen: the map from edge to edge, the rest on top of it |
| `height` | `60vh` without it; `fill`: down to the bottom of the window |
| `trail` | `false`: no trail above the map; none either with the legend, which is the way back out |
| `tiles` | the background, as tiles: `https://tile.openstreetmap.org/{z}/{x}/{y}.png` without it, `none` for none |
| `attribution` | who made the background, shown in a corner (`© OpenStreetMap` for the default); written as text |
| `id` | needed only with more than one map on a page |

## Marked, its parts, and the rest

- **One is marked:** at first the whole (`all`). The marked area has a white outline on a dark one, outside its edge, a gap away (`--promising-mark-gap`), so the parts' colours along their edges are seen whole (the edge drawn twice as wide, and an svg `mask` hides the area and the gap), its parts (the areas of the next layer in it) are clear, each with a colour of its own along the inside of its edge, and the areas next to the way in are shaded, so one can go sideways. In a kommun one sees its valdistrikt, the other kommuner of its län and the other län, not their kommuner.
- **Marking another:** clicking an area, on the map or in the legend, marks it. The map glides there. Clicking the marked area itself on the map shows it again; zoomed in on a point in it (a vallokal), it goes back to the area.
- **Several:** with shift (or ctrl, cmd) held, clicking one more of the same level marks it too, and clicking a marked one lets it go: `karta.kommuner=1080,1082`. Each has its parts, and the map shows them all.
- **Which areas are its parts:** the features of the next layer that have the code of at least one area on the way in, and of each they have, its id (see *Layers switched on and off*). A kommun lies in län `10` when its `Länskod` is `10`.
- **One file per area:** a file named with `{…}` is filled from the marked area: `geo/valdistrikt/{Kommunkod}.geojson`.
- **Levels passed over:** a layer the area is not divided into is passed over, and so is a level of one area: Gotland's län goes straight to its valdistrikt.
- **The colours along the edges:** each part's edge is drawn twice as wide in its colour, and an svg `clipPath` that uses the part's own path keeps only what is inside it. Two parts side by side have each its colour on its side of the border. The colours are `--promising-band-colours` hues round the colour circle, and areas that border on each other (share corners) get hues far apart: the one with the most neighbours first, each the hue farthest from its neighbours'. The same in the legend.
- **Names:** each source's `name:` is the property shown as the area's name.
- **Past the edge of the world:** one can zoom out until one world fills the room beside the legend, and move the map freely, but the world always stays under the middle of that room. Outside it the map is clear: the page shows.
- **Across the 180th meridian:** an area on both sides of it (the USA with the Aleutians, Russia, New Zealand) is shown by its parts on the side of its largest part, not as the whole world.
- **Moving freely:** drag to move the map, scroll or use + and − to zoom. A tooltip gives an area's or a point's name. The wheel zooms smoothly around the pointer, the way a click flies to an area; the map is drawn anew, and points grouped anew, only when it stops (Leaflet's own wheel zoom draws everything for every turn of the wheel).
- **Room beside the legend:** what is marked is shown beside the legend, not under it, and again when the room changes: the legend shown or hidden, made wider, full screen.
- **Coming back:** back on the page (from a vallokal's page), the map is where it was, and the legend scrolled as it was. Leaflet does not follow the window itself (`trackResize: false`): a window that changed size while the map was away (a scroll bar coming or going) moved it; the map's own size is told while it is on the page.
- **One element:** the map keeps its element, and Leaflet's map in it, from one draw to the next. Moving it and typing in its search do not draw the page again. Leaflet is given what to show after each draw (`Promising.drawn`), when the element is on the page and has a size.

## One's own area, and how much around it

`home` says which area is one's own at each layer (the filter's län and kommun, from the person logged in), `around` how much one sees around it:

| | |
|---|---|
| `solo` (Dolt) | only one's own area, as if the rest of the world were not there: the legend starts with it, the map shows nothing beside it, and only its points |
| `spotlight` (Undanstoppat) | one comes straight to one's own area, and down to its level one sees only the way in, nothing beside it, wherever one goes: marking its län shows the län and its kommuner under Hela landet, not the other län. The rest is reached from the rows above: Hela landet opens all the län. On the map the same: the areas above what is marked (the län, Hela landet) shaded, to click, nothing beside them |
| `beacon` (Nedtonat) | everything, as without it; one's own area has a ★ and the map starts there |

With several, the deepest solo is the world, and a spotlight deeper in it is seen within it.

## Layers switched on and off

With `switch:`, each layer and point source has a switch under the map:

```yaml
- map:
  - layers: rike, län, riksdagsvalkretsar, regioner, regionvalkretsar, kommuner, kommunvalkretsar, valdistrikt
  - fixed: rike
  - points: vallokaler, röstningslokaler, utlandsmyndigheter
  - switch: asked.lager
  - at-first: län, kommuner, kommunvalkretsar, valdistrikt, vallokaler
```

- **Gone into:** the layers on, in their order, one in the other. ../valgeografi gives every area the codes of all the others it holds or lies in (a list when there are several: Stockholms kommun is in six regionvalkretsar), so any of them can be gone into from any other. Deeper in, a layer shows what lies in all the areas gone into: under Skåne and the riksdagsvalkrets Skåne läns västra, the regionvalkrets Nordvästkretsen has the kommuner in both (Bjuv, Helsingborg, Höganäs), and its count is theirs.
- **A file per area** (valdistrikt) needs the field it is named by (`{Kommunkod}`) from the area above it; where there is one kommun (a regionvalkrets in one kommun) it is there.
- **The background** has a switch of its own, after the points.
- **Folded away:** the switches are under one line, `Lager · 7/11`; opened, tight, in columns, the layers, the points and the background each a group (`--promising-switch-font-size`, `--promising-switch-column`).
- **Points:** a point source switched off is neither on the map nor in the legend.
- **Which areas a point is in:** those its source's `areas:` names, and those these areas know: a vallokal's kommun has its riksdagsvalkrets and region, its valdistrikt its kommunvalkrets and regionvalkrets (the marked area's valdistrikt file is fetched for it). A source that names areas is in no other: the röstningslokaler (län, kommun) are in no valdistrikt, and are listed below them, as a vallokal of a valdistrikt there is no more. Only a source that names none is placed by the outline.

## The legend

The table beside the map has a row for each area the map shows, the same way:

- **The top:** `all`, with how many points there are (with solo, one's own area).
- **The way in:** each level's areas, sorted by name, the one gone into open with the next level inside it; the others shaded.
- **The marked box:** the marked row, white and bold, and its parts below it, a little darker, in a box with a white edge, round corners and a shadow. Marked in the legend, the row clicked starts where it was and glides to the top while its parts unfold (`--promising-unfold-time`; none with reduced motion); marked on the map, the box is at the top at once (also when it was marked already). Clicking the marked row again, or a point chosen, shows it on the map again and brings it to the top.
- **Levels:** each level is indented a little (`--promising-legend-indent`) and, outside the marked box, a shade darker (`--promising-legend-level-step`); the marked box starts at no indent, its parts one in.
- **The first line:** a picture, a dot or a label beside text of several lines is level with its first line.
- **A picture:** each row starts with a small square that looks like its area on the map: shaded, white, or with the part's colour along its edge.
- **Tabs:** a marked area of the last layer has its name and its point as two tabs in the white box: the area marked, its name is white and bold; the point chosen, the point is, opening into the row about it below, and clicking the area's name goes back to the area alone.
- **The last layer:** a row has its points, each a dot as on the map and its name. Clicking it goes to the point, as clicking it on the map does, and a row below tells about it (`item-info`) with a link to its page (`item-page`). A point in none of the parts (a vallokal of a valdistrikt there is no more) has a row of its own, after the parts, in the points' column with the area's empty.
- **The same look:** a row and its area have the same classes, `promising-marked`, `promising-part`, `promising-shaded`, `promising-hover` and `promising-dim`, and the same colours. How everything looks is in css variables in one `:root` block at the top of `system/map.css` (the map's own css), in groups: the mark (`--promising-mark-…`, `--promising-halo-…`), the veil outside (`--promising-veil-…`), the parts and their colours (`--promising-edge-…`, `--promising-band-…`, hue, saturation and lightness), the points (`--promising-point-…`: colours, how much they show, how big as one zooms, `cell` for those that become one), and the legend (`--promising-legend-…`, `--promising-swatch-…`, `--promising-dot-…`, `--promising-home`). A site overrides them in its own css. The map reads those for the points and the parts' colours when it draws them, so a change shows at the next draw (a zoom, a click).
- **Pointing:** at a row lights up its area on the map, at an area its row; at a point in the legend, a ring around it on the map. At the row of an area with no outline (a land, `by:`), its points are gathered as one, with how many they are, when they lie close on the map, or else each has a ring.
- **Keys:** the marked row has the focus. Tab, or the arrows up and down, go from row to row, and the row with the focus is lit up on the map as when pointed at. Right (or Enter, space) marks it; left marks the one above it.
- **Wider or narrower:** drag its right edge; double click for the default. The width is remembered in the browser.
- **No scroll bar:** it scrolls with the wheel and the keys.
- **Without the map** (`map-if` false) the legend is a table on the page, going in the same way.

## Search

The field (`search:`) looks in what was marked when one began to type. While typing, it waits a moment, and until `search-min` letters (Enter searches anyway); a line runs under it while it works. What is typed goes into the model, and the address, without the page being drawn again, so the field keeps its focus.

- **With the legend** the parts whose names, or the names of what is in them (an area of a file that has come, a point), hold what was typed are shown, opened as far as it is found, with what was typed marked (`--promising-search-mark`). A few files more are fetched to look in.
- **What does not hold it** is as `search-outside` says (`asked.filter.sökning` on the filter page): `beacon` (Nedtonat) grey where it is (`--promising-search-miss`), `spotlight` (Undanstoppat) behind a row of how many (`search-more`: `{n} till som inte matchar`), opened by clicking it, `solo` (Dolt) left out.
- **Going in:** the search holds below where it began. Having searched for A in a län and found A1, A2 and A3, marking A2 keeps A1 and A3 beside it (and the others as `search-outside` says). Gone elsewhere, outside where it began, it begins there.
- **Without the legend** it lists what is found, areas and points, under the field; choosing one goes there. Arrow down goes into the list.
- **The map** dims the parts that do not hold it, and shows only the points that do.
- **The model** starts it from the filter's (`- sök: filter.sök` in the structure, see [filter.md](filter.md)). Escape, or the field's ×, empties it, and the marked box is at the top of the legend again.

## Points

- **Without a place:** an item without latitude and longitude is listed in the legend (by its `areas:`), with a ring instead of a dot, but not drawn on the map.
- **Under the areas:** the points lie at the bottom, seen through the clear parts and under the shade outside. A click near one, or pointing at it, goes through the areas to it: its name is shown instead of the area's. A click does what the tooltip says: with a point's name shown, it goes to the point; with an area's, to the area (without a pointer, a touch, to the point near it).
- **To click, the points of the area marked:** a kommun's röstningslokaler, a valdistrikt's vallokal, or all once one is close (zoom 11). In a län its röstningslokaler lie among its kommuner, and a click goes to the kommun; in a kommun, to the valdistrikt, and then its vallokal can be clicked. The others are small dots, growing as one zooms in.
- **Bright or shaded:** the points in the area one is in are bright, the others shaded. At the top all are bright.
- **Which area a point is in:** what its source's `areas:` in `meta/data.yaml` says, by its fields (a vallokal belongs to its valdistrikt also when it lies outside it); without `areas:`, the areas whose outline it is inside. See [data.md](data.md).
- **The last layer:** a marked valdistrikt and its vallokal are lit up, and the map shows both.
- **Going to a point:** clicking one, on the map or in the legend, marks the areas it is in, all the way down, marks it and shows a few hundred metres around it. It is kept with the areas, under the source's id (`karta.vallokaler=10/80/0903`, its `key:` joined by `/`).
- **On top:** the points of a marked valdistrikt (its vallokal) and the point chosen lie over everything, over the veil too, and are clicked before those under them.
- **Points on each other:** with `cluster` (not `false`), points closer than about 26 pixels (`--promising-point-cell`) become one circle with how many they are. Clicking it zooms in, or, when they are all at the same place (one school for three valdistrikt), goes to it. A tooltip lists the names.

## While waiting

A file on its way, or the areas of a point clicked, show a spinner on the map, if it takes a while (the builtin `- spinner:`, see [yaml.md](yaml.md)).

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

The map can start where the filter says, and the search with the filter's text, see [filter.md](filter.md):

```yaml
  - asked:
    - karta
    - karta.län: filter.län
    - karta.kommuner: filter.kommun
    - sök: filter.sök
```

## The layers

The map layers in `site/data/geo/` are made by `../valgeografi` from the valdistrikt of the whole country: rike, län, regioner, riksdagsvalkretsar, kommuner, regionvalkretsar, kommunvalkretsar and valdistrikt per kommun. The areas reach out over the water, as the valdistrikt do, so they are drawn half see-through over the background.

The utlandsmyndigheter in `utlmynd.json` have `LATITUD` and `LONGITUD`: approximate, where OpenStreetMap's geocoder (Nominatim) finds the town of the name within the country, and four by hand (Nuuk, Água de Pau, Doha, Los Cristianos). Their map has no outlines: it groups them by their `LAND` (`by:`, below).

## The background

The tiles are fetched by the browser from the server in `tiles`. The default is OpenStreetMap's own, which is fine for trying things out but asks heavy users to find another server (its tile usage policy). Others are given the same way, e.g. `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png`, a lighter one that lets coloured areas stand out.

## The code

| | |
|---|---|
| `system/map-data.js` | where one is and what is in what: the layers on the way in, the parts of an area, the areas a point is in, what is marked and its parts, marking |
| `system/map-legend.js` | the legend: its rows, the search, the keys, how it scrolls to what is marked |
| `system/map.js` | the builtin `- map:`, its parameters, Leaflet: the areas, the outline, the points, moving and zooming |
| `system/map.css` | how it all looks, its variables at the top |

They are loaded in that order and share what they have in `Promising.map`. The tests: `system/test/map-tests.js` (in the browser on the test page, and in `jsc system/test/jsc/run.js`), and `jsc system/test/jsc/scenarios.js`, the map and its legend on the site's own data, with as little of Leaflet as the map uses (`system/test/jsc/leaflet.js`), so its code runs though nothing is drawn.
