# The yaml format

A page is a list of **nodes**. A node is an entry with one key.

```yaml
- h1:
  - text: Min rösträtt
- p:
  - class: intro
  - text: Du får rösta i {provided.user.rösträtt.kf}.
```

```html
<h1>Min rösträtt</h1>
<p class="intro">Du får rösta i Kommunfullmäktige i Sigtuna.</p>
```

Inside an element, a **scalar** value is an attribute and a **list** is a child.

## Text and values from the model

`{path}` reads from the model, in text and in attributes.

| Yaml | Result |
|---|---|
| `text: Hej {provided.user.namn.fnamn}` | `Hej Tvåan` |
| `text: '{nope}'` | **[{nope}]** in red, so the mistake is visible |
| `text: '{n}'` with `n: null` | nothing |
| `text: '{provided.user.namn}'` | the object as json |
| `disabled: '{vars.disabled}'` | the attribute only if the value is true |
| `text: 'Vad vill {site.fr.result.namn.fnamn \|\| personen framför dig} göra?'` | the first that has a value: the name, or else the text |

`||` gives something to fall back on when a path is missing, `null` or empty. There can be several, `{provided.user.smeknamn || provided.user.namn.fnamn || du}`. A part with a space, or in quotes (`'du'`), is text; the others are paths. If the last one is a path that is missing too, it shows itself in red.

Text is always text. `<b>` in yaml or in the model is shown as characters.

## Empty elements and attributes

| Yaml | Html |
|---|---|
| `- hr: []` | `<hr>` |
| `- p:` `- text: null` | `<p />` (written explicitly empty) |
| `- p:` `- class: x` (no text) | `<p class="x" />` |
| `- p:` `- text: ''` | `<p></p>` |
| `- input:` `- disabled: null` | `<input disabled>` |

In the browser the three empty `p` are the same; the difference is kept in the yaml and shown in the code view. Note that `text:` with nothing after it *is* `null` in yaml, so `<p></p>` is written `text: ''`.

## Svg

`- svg:` and everything inside it are drawn as svg, so icons can be written in yaml:

```yaml
- svg:
  - viewBox: '0 0 256 256'
  - aria-hidden: 'true'
  - path:
    - d: M228,192a4,4,0,0,1-4,4H80 …
```

The up link in `components.yaml` (`breadcrumb`) is drawn like that, from `provided.parent_page`: `{ href, title }` of the page above, or null at the top.

## Switched off

A key that starts with `_` is switched off: left out, but kept in the file. One character turns a part off and on again, and unlike a `#` comment it survives every save.

```yaml
- p:
  - _class: intro             # the attribute is not set
  - text: Shown
- _p:
  - text: Not shown
- _div:                       # a whole part, everything under it
  - h2:
    - text: Not shown either
```

It works everywhere: elements, attributes, `if` branches, component variables, and the fields of the meta files (`- _syfte: …` in a person). With `dev-variables` on, switched off parts are shown greyed and struck through, marked with their key.

## if

The first branch whose condition is true is drawn. A path is true unless it is empty text, an empty list, `false` or `null`. `!` negates. A comparison compares with a number, a text, `true`/`false`/`null` or a `{path}`: `provided.user.ålder >= 18`, `asked.user == 2`, `provided.time < 2026-09-01`.

```yaml
- if:
  - provided.user.rösträtt.rd:
    - p:
      - text: Du får rösta i riksdagsvalet.
  - '!user':
    - p:
      - text: Logga in för att se din rösträtt.
  - else:
    - p:
      - text: Du får inte rösta i riksdagsvalet.
```

`in` asks for one of several: one of the dimensions, one of the values, or a list holding one of them. A text with commas is a list: `asked.visa in (karta)` is true for `tabell,karta` (a filter with `multiple: true`).

```yaml
- if:
  - provided.dimension in (V, P, L):
    - p:
      - text: Du ser sidan som väljare, parti eller lokal valadministratör.
  - provided.user.kommun in (Lund, Malmö):
    - p:
      - text: Skåne!
```

Axioms (`provided.axiom.x`) and dimensions (`provided.dimension.x`) are read the same way, see [axioms.md](axioms.md) and [dimensions.md](dimensions.md).

## per

One copy per item in a list (or per value in an object). The item gets the name in brackets.

```yaml
- ul:
  - per:
    - persons[p]:
      - li:
        - text: '{p.namn.komplett}'
```

With two names, the first is the key: the name in an object, the place in a list (from 0). E.g. the names of the axioms that are true right now:

```yaml
- ul:
  - per:
    - axiom[name, value]:
      - if:
        - value == true:
          - li:
            - text: '{name}'
```

(`value == true` and not just `value`, since `axiom` also holds the news, `<id>-news`, which are texts.)

`for` is an ordinary attribute again: `- label: [ - for: namn ]`.

## Links

```yaml
- a:
  - href: page:rösträtt
  - text: Min rösträtt
```

`page:` links switch page without reloading, keep the back button working and can be opened in a new tab. `javascript:` and `data:` links are removed. A link can also give parameters of `asked`: `page:röstningslokal?lokal={l.id}` (the parameters are told apart before `{…}` is filled in, so a value may hold `&`). The page keeps them if its part of the structure declares them, see `asked` in [site.md](site.md).

`back:` goes to the page one came from, at the address it had then, so what was open or chosen there is still open, and as far down as one was. (The back button goes back that far down too.) Arrived by a saved link there is no such page: `back:vallokaler` goes there instead, and `back:` alone to the page above. The component `back` in `components.yaml` is such a link:

```yaml
- back:
  - to: vallokaler          # when there is no page to go back to
  - text: < Till listan     # instead of < Tillbaka
```

## Fields and buttons

`to` binds a field to the model. Typing writes the value without redrawing the page.

```yaml
- input:
  - type: text
  - to: anmälan.namn
- input:
  - type: checkbox
  - to: anmälan.godkand
```

On a button (or any other element) `to` sets a value when clicked and redraws.

```yaml
- button:
  - text: Skicka
  - to: anmälan.skickad      # set to true, or to value
- button:
  - text: Logga ut
  - to: asked.user
  - value: null
  - go: utloggad              # then go to a page
- button:
  - text: ☰
  - toggle: ui.menu_open      # flip true/false
- tr:
  - toggle: tabell.öppen      # open this row (set to value), or close it if it is open
  - value: '{l.name}'
```

## On its way

When a link or a button with `go:` goes to a page, the new page is first prepared out of sight, with the json it needs, and shown when it is ready. Meanwhile what was clicked shows that it is on its way: a striped bar grows from its right edge to the left (`promising-progress` in `system/promising.css`), and fills up quickly when the page comes. `- data-progress: null` on an element around the link shows it there instead, e.g. a whole table row:

```yaml
- tr:
  - data-progress: null
  - th:
    - a:
      - href: page:utlandsmyndighet?myndighet={r.id}
      - text: '{r.name}'
```

A form with `call:` shows it on its button while the service answers. Before the first page is ready there is such a bar along the top of the window. The class can also be set by hand: `- class: promising-progress`.

## Grouped lists

`- group:` groups the items of a json list (or a list in the model) by some fields, counts and sorts them, for a table whose rows open one by one. The tree is drawn with what follows the parameters.

```yaml
- group:
  - in: röstningslokaler.json
  - by: LÄN, KOMMUN            # outermost first
  - name: LOKAL                # what an item is called
  - key: LÄNSKOD, KOMMUNKOD, LOKAL   # what tells items apart; several fields give 14/80/Nordstan
  - open: asked.öppen
  - as: tabell
  - table:
    - tr:
      - td:
        - text: '{tabell.count}'
    - per:
      - tabell.groups[l]:
        - tr:
          - toggle: '{l.toggle}'
          - value: '{l.name}'
          - td:
            - text: '{l.name} {l.count}'
        - if:
          - l.open:
            - per:
              - l.groups[k]: …
```

Every row has `name`, `count`, `items`, `groups` (the rows inside, the items in the last group), `open`, `toggle` and `level`; an item also has `data`, and `label` with `- label: LOKAL` (e.g. a link text next to the name). The component `funneling-table` in `components.yaml` draws such a table with any number of levels (it calls `funneling-rows` for the rows inside an open one). The json is loaded once, and the page is drawn when it has come. See `system/group.js`.

`- find:` gives one item, e.g. the one a link points to; null if there is none, so a form for it starts empty.

```yaml
- find:
  - in: röstningslokaler.json
  - key: ID                      # 1082-001; several fields are joined with /
  - value: '{asked.lokal}'
  - as: röstningslokal
  - h1:
    - text: '{röstningslokal.LOKAL || Ny röstningslokal}'
```

If the model already has an item at `own` (default `site.<as>`, e.g. `site.röstningslokal`) with the same key, e.g. sent there by a form with `to: site.röstningslokal`, that one is shown.

`- autofocus: null` on a field gives it focus when the page is shown, and again whenever the page is drawn after the focused element went away, e.g. a button like *Försök igen* that is gone once pressed.

## Components

Defined in `components.yaml`, called like an element. Entries become `{vars.x}`.

```yaml
- component:
  - id: greeting
  - vars-defaults:
    - title: page-title       # filled from the structure when the caller leaves it out
    - who: du                 # or just a value
  - p:
    - text: Hej {vars.who}, välkommen till {vars.title}.
```

```yaml
- greeting:
  - who: Tvåan
  - href: page:rösträtt
```

`vars-defaults` knows `page-title`, `page-icon` and `page-color`, all read from the page `vars.href` points to. Any other value is used as it is, so `- text: Hej` gives `{vars.text}` the text Hej when the caller leaves it out.

Nested entries become an object, as in the meta files: `- namn: [ - fnamn: Bo ]` is `{vars.namn.fnamn}`.

### A page's own components and axioms

A page can define components and axioms for itself, written exactly as in `components.yaml` and `axioms.yaml`, at the top level of the page (by convention first). They are not drawn; they only exist while that page is shown. If one is needed elsewhere later, move it to `components.yaml` or `axioms.yaml` as it is.

```yaml
- axiom:
  - id: steg-bild               # provided.axiom.steg-bild, worked out after the global axioms
  - all:
    - fr.result
    - '!fr.bild'
- component:
  - id: fr-kort                 # - fr-kort: [] on this page
  - div:
    - class: fr-card
    - text: 👤
- if:
  - provided.axiom.steg-bild:
    - fr-kort: []
```

One with the same id as a global component or axiom wins on the page. Both are listed on `meta/axioms` and `meta/components`, under their page.

The component `layout`, if it exists, is drawn around every page. In it, `- page: []` is the current page.

## Builtins

Written in js, used like components.

| Node | |
|---|---|
| `- page: []` | the current page, with its title as h1 if it has none |
| `- menu:` `- structure: default` `- root: väljare` | the pages of a structure as nested lists; both entries optional |
| `- search-field:` `- in: structure:väljare` `- placeholder: Sök…` | a field that filters while you type, see below; also `- search:` unless the site has a component with that name |
| `- map:` `- layers: län, kommuner` `- points: vallokaler` | a map of areas to go into, on a background map (Leaflet), see [map.md](map.md) |
| `- spinner:` `- text: Hämtar…` | a wheel that turns, shown only if it takes a while (after 0.4 s); the map uses it while it waits |
| `- filter:` `- name: kommun` `- in: kommuner` | one value of the filter, with a field to change it, see [filter.md](filter.md) |
| `- person:`, `- axiom:`, `- structure:` … | a record from a meta file, see [meta.md](meta.md) |

## Search

`in` is what is searched: `structure` (the default), `structure:väljare` (a part of it), `page:faq` (the parts of a page, all of it while nothing is typed) `vallokaler.json` (a json list in `data/`) or a list in the model, like `persons` or `shared.incidenter`. For json and the model, `fields` are the fields to search and show, paths into each item (`namn.komplett`); without, all plain values are searched.

Any entry besides `in`, `fields`, `placeholder`, `empty` and `max` is how the hits look. It is drawn in the field's own list, and only that list is drawn again while you type, never the page. It sees `search.hits`, `search.term` and `search.none` (something typed, nothing found):

```yaml
- search-field:
  - in: vallokaler.json
  - fields:
    - LOKAL
    - KOMMUN
  - placeholder: Sök vallokal…
  - max: 20
  - ul:
    - per:
      - search.hits[v]:
        - li:
          - text: '{v.LOKAL}, {v.KOMMUN}'
  - if:
    - search.none:
      - p:
        - text: Ingen vallokal hittades.
```

Without it the field lists the hits itself, with `empty` when nothing is found. A hit in a structure is `{ href, title, snippet, link }` (`link` is `page:<href>`), in a json file the item itself.

The search in the main menu is a component in `components.yaml`, named `search`, built on `search-field`, so its look is yaml like everything else; change it there.

Every word typed must match. The field keeps what was typed when the page is drawn again.

## Forms

A form never sends to an address: `action`, `method`, `target` and `formaction` are removed. Sending it writes the named fields to the model.

```yaml
- form:
  - to: incident              # { typ: …, beskrivning: … }
  - go: tack                  # optional: then go to a page
  - input:
    - name: typ
    - required: null
  - textarea:
    - name: beskrivning
  - button:
    - text: Skicka
- if:
  - incident:
    - p:
      - text: 'Skickat: {incident.typ}'
```

`- store: incidenter` also adds it to a shared file everyone sees, see [backend.md](backend.md). `- call: folkbokföring` sends it to a service instead, and its answer comes to `to`, see [services.md](services.md).

## Never created

`script`, `iframe`, `object`, `embed`, `frame`, `base`, `meta`, `link`, `style`, `template`, attributes starting with `on`, and the attributes that send a form somewhere.

## Canonical yaml

The system only accepts yaml in exactly the shape it writes itself. That makes "correctly formatted" something the browser and the backend can check the same way: a text is valid when writing what it contains gives back the same text.

```js
Promising.yaml.validate(text)   // null, or which line differs and how
```

The rules:

- two spaces of indentation; a list under a key is **not** indented further
- one space after `:` and `- `
- strings are plain when they can be, otherwise `'single quoted'`; with line breaks or control characters `"double quoted"`
- quoted are strings that would read back as something else: `'null'`, `'yes'`, `'1'`, `'2026-09-13'`, `'{vars.x}'`, `'Inloggad som:'`
- empty values are written `null`, `[]`, `{}` or `''`
- no comments, no `---`, the file ends with one line break

```yaml
- p:
  - class: intro
  - text: 'Inloggad som:'
- if:
  - '!user':
    - hr: []
```
