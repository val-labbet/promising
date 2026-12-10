# The meta level

The meta files are pages too. `?page=meta/axioms` draws `meta/axioms.yaml` itself: the file is a list of `- axiom:` entries, and `axiom` is a builtin that draws one axiom. The same file is read into the model. One source, two uses.

| Page | File | Each entry shows |
|---|---|---|
| `meta/pages` | | the start of the meta level: the meta pages, now and changes |
| `meta/structures` | `structures.yaml` | the structure as a tree, with a button to use it |
| `meta/axioms` | `axioms.yaml` | true or false right now, and the news; then the axioms pages define for themselves |
| `meta/persons` | `persons.yaml` | one table, a row per person so the fields can be compared, with a button to log in as them; an object is a column per value (`namn.fnamn`), its columns tinted together |
| `meta/components` | `components.yaml` | what it looks like, and the code; then the components pages define for themselves |
| `meta/dimensions` | `dimensions.yaml` | a switch, and the css class |
| `meta/model` | `model.yaml` | the start values |
| `meta/links` | `links.yaml` | a saved state, with a link that goes there |
| `meta/data` | `data.yaml` | a source of data: its file and rows, key, whether it can be saved, the pages that use it; a service with its latest calls, see [data.md](data.md) |

Every record has an `id`. It is shown on the record and used as its html id (`axiom-brevröstning-aktivt`), and a record without one, or with an id used twice, is marked in red.

Since axioms and dimensions are worked out on every change, `meta/axioms` shows them switch as you move the timeline.

## The overview

`meta/pages` is made by the system and shows

- **Meta pages**: the menu of the meta level (below).
- **Now**: the person, the time, the structure, the dimensions switched on and the axioms that are true.
- **Changes**: the files changed in this browser and not saved yet, with Save and Undo, and with a key the latest saves from the backend: when, who and which file.

## Saved states

A saved state is a link that puts the site where it was: page, person, structure, time and the dimensions switched on by hand.

```yaml
- link:
  - id: trean-valfunktionär
  - title: Trean som valfunktionär
  - page: valfunktionär
  - user: '3'
  - time: '2026-09-13T21:00:00'
  - dim: dev-variables
```

Any other entry is a parameter of `asked`, as in the address (`- valdistrikt: 10/82/0515`); the page keeps it if its part of the structure declares it. Following the link keeps changes made in the browser; the address it shows (`?page=valfunktionär&user=3&…`) can also be copied or opened in a new tab.

*Save this state* in the panel adds where you are now, with the name you give it, last in `links.yaml`. With a key it is saved at once, otherwise it is a changed file like any other. Edit or remove links on `meta/links` with `dev-code`.

## Browsing

The panel has one link, to `meta/pages`; the meta pages are listed there. A site can give them titles and a menu with a structure of its own (the pages below `meta/pages`, or all of it, are the menu):

```yaml
- structure:
  - id: meta
  - structure:
    - href: meta/pages
    - title: Metanivån
    - structure:
      - href: meta/axioms
      - title: Axiom
```

`?structure=meta` makes it the main menu.

## Editing

Switch on `dev-code` on a meta page and the editor in the panel holds that file. Changes are applied as you type: edit an axiom and the pages that use it follow. Download the file, or (later) save it through the backend.

## Drawing records your own way

A component in `components.yaml` with the same name is used instead of the builtin. Its variables are the record's entries:

```yaml
- component:
  - id: person
  - article:
    - h2:
      - text: '{vars.namn.komplett}'
    - p:
      - text: '{vars.syfte}'
```

The builtins can also be used on ordinary pages, e.g. one person:

```yaml
- person:
  - id: '2'
  - namn:
    - komplett: Tvåan Tvåansson
```
