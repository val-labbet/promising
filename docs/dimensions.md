# Dimensions

A dimension is a point of view, switched on and off by hand: which hat you look at a page with (*party official*, *easy to read*) and what you may do there, including the tools for building a site (`dev-*`). They live in `meta/dimensions.yaml`.

What simply is true or false, like being logged in, is not a dimension but an [axiom](axioms.md).

```yaml
- dimension:
  - id: partifunktionar
  - title: Partifunktionär
  - group: role                     # switched on and off in the panel
- dimension:
  - id: dev-code
  - title: Redigera yaml
  - requires: provided.dimension.partifunktionar   # can only be on while this holds
```

`requires` takes conditions written as in `if` (see [axioms.md](axioms.md)), one or a list, and can use axioms: `requires: provided.axiom.logged-in`.

An active dimension shows up in three places:

| | |
|---|---|
| `provided.dimension.<id>` in the model | on and allowed, so pages can use `if` (`asked.dimension.<id>` is switched on by hand) |
| the class `dim-<id>` on `<body>` | so css can show and hide whole layers |
| `?dim=dev-code,dev-slow` in the address | the ones switched on by hand, so a link keeps them; they replace those `model.yaml` starts with, and `dim=none` is none at all |

```yaml
- if:
  - provided.dimension.partifunktionar:
    - a:
      - href: page:anmäl-kandidat
      - text: Anmäl kandidater
```

```css
.internal-note { display: none; }
body.dim-partifunktionar .internal-note { display: block; }
```

A dimension that changes much of the look can have a css file of its own, relative to the site. It holds only while the dimension is on, so its rules need no `body.dim-<id>` in front, and `site.css` stays free of them:

```yaml
- dimension:
  - id: C
  - title: C - Central valadministratör
  - css: dim/C.css
```

```css
/* site/dim/C.css */
footer { border-top: 10px solid #db8030; }
```

The files come after `site.css`, in the order of `dimensions.yaml`, so with two on the later one wins where they differ. They are all loaded from the start, so switching is at once.

## The panel

The panel is open while `ui.panel_open` is true; the site decides where the button is:

```yaml
- button:
  - text: ⚙
  - toggle: ui.panel_open
```

It has sections that open one by one (which are open is kept in the browser). A closed section shows what is chosen in it after its title.

| section | | after the title |
|---|---|---|
| Content | `dev-text`, `dev-variables`, `dev-code` (with the files changed under it) | the tools switched on |
| Test person | log in as any test person, link to `meta/persons` | who is logged in |
| Dimensions | the dimensions that are not dev, with checkboxes, link to `meta/dimensions` | those switched on |
| Axioms | every axiom, true or false; shown, not chosen; link to `meta/axioms` | the true ones |
| Structure | choose the structure, `dev-menu`, link to `meta/structures` | the structure |
| Simulate | the point in time, `dev-slow` | the time when moved from now, and *Slow* |
| The model | the model as a tree: change values, add new ones | |

A dimension the current page never asks about is greyed: no condition read `provided.dimension.<id>` while the page was drawn (`provided.dimension in (…)` counts), no css rule has `.dim-<id>`, and it has no `css` file. Switching it on changes nothing on that page.

The titles can be the site's own, in `model.yaml` under `config`:

```yaml
- panel:
  - content: Hantera innehåll
  - person: Testperson
  - dimension: Dimension
  - axiom: Axiom
  - structure: Struktur
  - simulate: Simulera
  - time: Tidpunkt
  - slow: Långsam
  - model: Modellen
```

Test persons: each person's path through the current page is the `if` branches taken: persons with the same colour (frame and background) take the same path, persons without colour the same path as you, and a dotted frame means your path with other text (e.g. their own name). The hover text shows how a path differs: `+` true for them only, `−` true for you only.

Point in time: a timeline, and the time to the minute. Axioms follow. *Now* goes back to now, and the time is no longer shown after the title or kept in the address.

## The dev dimensions

They are always there, also without `dimensions.yaml`. List them in it to give them other titles or another order.

| id | |
|---|---|
| `dev-text` | Click a text on the page to edit it. You edit the yaml text, `{path}` and all. Enter starts a new paragraph after it, Escape cancels. Text that comes from a component's variable is changed where the component is called. |
| `dev-code` | The yaml of the page, in the panel right under the switch, and under it the files changed here, to save, download or undo, and upload of a file. The yaml is applied as you type. For a meta file, go to its page: `meta/axioms` is `meta/axioms.yaml`. Text that is not canonical is still applied, with a note; downloads are always canonical. The yaml is coloured, and the line with a problem is marked: red when it cannot be read, orange when it is not canonical. Enter starts the next entry (`- `), two spaces further in after a line ending in `:`; Shift+Enter is a plain new line. |
| `dev-variables` | Marks what the page is drawn from: `if` conditions on the elements they let through and every `{path}` in the text, and the switched off parts (`- _p:`) greyed and struck through. |
| `dev-menu` | Checkboxes in the menus to hide pages, and a download of the structure without them. Hidden pages are left out of menus and search. |
| `dev-slow` | A slow connection, to see what waiting is like. Three sliders under the switch, in ms: *Not cached* (a file the first time, json, the first page; 1500), *Cached* (a page change where everything is already here; 0) and *Services* (1000). Also `slow: [ - fresh: 3000, - cached: 500, - services: 2000 ]` under `ui` in `model.yaml`. |

Changes made with the dev dimensions stay in the browser until they are downloaded (or, later, saved through the backend). `dev-code` shows what has changed.
