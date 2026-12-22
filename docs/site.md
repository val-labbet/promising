# A site

A site is a folder with an `index.html`, a `site.js`, css and three folders: `meta/` (the files that describe the site), `pages/` and `data/`.

```
index.html      loads system/*.js and site.js
site.js         what is special about this site, then Promising.start()
site.css        the look
meta/
  model.yaml        start values
  structures.yaml   menus
  components.yaml   reusable pieces and the layout
  persons.yaml      test persons
  axioms.yaml       true or false about the model, see axioms.md
  dimensions.yaml   roles and layers, see dimensions.md
  links.yaml        saved links, see meta.md
  data.yaml         the data, see data.md
pages/
  *.yaml            pages
data/
  *.json            lists, e.g. vallokaler.json, for in: in find, search and group
  *.yaml            shared files, see backend.md
                    (all of them described in meta/data.yaml, see data.md)
dim/
  *.css             css of a dimension, see dimensions.md
```

The page `meta/axioms` is the file `meta/axioms.yaml`, the page `start` is `pages/start.yaml`. A data file is named without its folder: `in: vallokaler.json`.

## Names

The site's own names are Swedish, spelt as they are, with words joined by `-`: the page `rösta-från-utlandet` is the file `pages/rösta-från-utlandet.yaml` and `?page=rösta-från-utlandet` in the address. The same goes for ids (`brevröstning-aktivt`), person fields (`provided.user.rösträtt.kf`), keys in `site` (`site.anmälan`) and values `site.js` adds to the model (`provided.fokus-val-datum`, read in js as `model.provided['fokus-val-datum']`). A key that starts with `_` is switched off (see [yaml.md](yaml.md)), so `_` is not used in names.

The system's own keys stay English, with `_`: `asked.user`, `ui.menu_open`, `config.login_page` …

## site.js

```js
Promising.derive(model => {
  const user = model.provided.user;
  model.provided.greeting = user ? `Hej ${user.namn.fnamn}` : 'Hej';
});

Promising.start({ root: '#app', backend: '../system/api.php' });
```

`derive` runs on every change, before the axioms. Use it for values computed from other values. `Promising.axioms.type()` adds axiom types of your own.

## The model

One plain object, `Promising.model`, in five parts. Nothing else lives at the top, so it stays easy to see what is what (`Promising.set` warns about a path in none of them).

| Part | What | Set by |
|---|---|---|
| `asked` | what the user asked for: exactly what the address holds | the address, links, the panel, forms that choose something |
| `config` | the site's settings, fixed while it runs | `model.yaml` |
| `provided` | what the system works out before every draw | never by hand: it is worked out again |
| `ui` | how the screen is now; never shared | buttons, the panel |
| `site` | everything else: what forms send, and so on | forms, `to:` |

```yaml
# model.yaml: where asked starts, and config, ui and site
- model:
  - asked:
    - structure: default
    - user: O
    - dimension:
      - V: true
  - config:
    - site_name: Promising
    - login_page: login
```

### asked

| Key | |
|---|---|
| `page` | the current page |
| `user` | the test person's id; a site can have a person who is not logged in, e.g. `O` |
| `structure` | the active structure, `default` unless told otherwise |
| `time` | the point in time the site is shown at; null is now |
| `dimension` | the dimensions switched on by hand: `asked.dimension.V` |
| `filter` | what one wants to see, on every page: `asked.filter.kommun`, see [filter.md](filter.md) |

These are global: they go along to every page. In the address: `?page=x&user=2&structure=snål&time=2026-09-01T12:00&dim=V,dev-code`. What the address says replaces what `model.yaml` starts with: `model.yaml` with `dimension: [ - V: true ]` and `&dim=C` gives C only.

A part of the structure can declare parameters of its own, for that page and the pages below it:

```yaml
- structure:
  - href: vallokaler
  - title: Vallokaler
  - asked:
    - valdistrikt
    - öppen
  - structure:
    - href: vallokal-uppgifter
```

`asked.valdistrikt` and `asked.öppen` (the open rows of a funneling table) are then in the address while you are on `vallokaler` or `vallokal-uppgifter`, so a link like `page:vallokal-uppgifter?valdistrikt=10/82/0515` points to one item and can be saved or sent, and the back button brings them back. A parameter belongs to the page that declares it: going somewhere it is not declared, or declared by another page (`utlandsmyndigheter` has an `öppen` of its own), it is gone. An object is written with dots in the address: `öppen.LÄN=Blekinge län`.

A parameter can start from the filter when one arrives at the page: `- karta.län: filter.län`, see [filter.md](filter.md).

### config

| Key | |
|---|---|
| `site_name` | after the page title in the browser tab |
| `login_page` | shown instead of pages whose `requires` does not hold |
| `filter_page` | the page with the filter's entries, loaded at the start whatever the structure ([filter.md](filter.md)) |
| `time_min`, `time_max` | the ends of the timeline in the panel |
| `panel` | the titles of the panel's sections, see [dimensions.md](dimensions.md) |

A site adds its own.

### provided

| Key | |
|---|---|
| `user` | the person in `asked.user`, looked up in `persons` |
| `persons` | every test person |
| `time` | `asked.time`, or now |
| `axiom` | every axiom: `provided.axiom.<id>` and `provided.axiom.<id>-news` |
| `dimension` | every dimension, on when switched on by hand and allowed: `provided.dimension.<id>` |
| `start_page` | the first page of the active structure |
| `parent_page` | the page above this one in the structure, `{ href, title }`, or null |
| `previous_page` | the page before; links to it and its parents get the class `related` |
| `previous_address` | the address of the page before as it was when left, with its own parameters; what `back:` links go to |
| `return_page` | where the login page goes afterwards: the page you came from |
| `shared` | the entries of the shared files: `provided.shared.<id>`, see [data.md](data.md) |
| `backend` | `available`, `name` (of the key), `message`, `conflicts`, `log` |

What `site.js` derives goes here too, e.g. `provided.datum-text`. The elections come from `data/valtillfällen.json` (made by `../valgeografi`), loaded at the start; the first page waits for it:

- `provided.valtillfällen`: every valtillfälle, oldest first, each with `läge` (`kommande`, `idag`, `genomfört`) and `läge-text` as of `provided.time`. The pages `valtillfällen-översikt` and `valtillfälle` show them.
- `provided.fokus-val`: the nearest election within −14 to +365 days of a type the user may vote in, `{ datum, typer, kod }`, and `fokus-val-datum`, `dagar-till-val`, `val-dagar-text` from it; the axioms count from `fokus-val-datum`.

### ui

| Key | |
|---|---|
| `menu_open` | closed again on every page change |
| `panel_open` | the panel |
| `fullscreen` | the browser's full screen, and the class `fullscreen` on `<body>` so the site can use the width: `- button: [ - toggle: ui.fullscreen ]`. A selector shows only that part of the page: `- button: [ - to: ui.fullscreen, - value: '.fr' ]`. Escape sets it false |
| `menu_hidden` | pages hidden from menus and search, by href |
| `slow` | how slow `dev-slow` is |
| `group` | the open rows of a group without `open:` |

Change the model only with `Promising.set(path, value)`.

## The meta files

They use the same one-key entries as pages, so the system can both read them and show them as pages: `?page=meta/persons` is `meta/persons.yaml`, see [meta.md](meta.md).

```yaml
# model.yaml
- model:
  - asked:
    - user: O
  - config:
    - site_name: Promising
```

```yaml
# structures.yaml – a page's icon, colour and requires are inherited by the pages below it
- structure:
  - id: default
  - structure:
    - href: start
    - title: Start
    - structure:
      - href: väljare
      - title: Jag som väljare
      - icon: 🗳️
      - color: '#1a6e3c'
```

A structure can use another, as components use components: an entry named after it is replaced by its pages, where it stands. At the top they are the structure's own pages, inside a page they are the pages below it.

```yaml
- structure:
  - id: valgeografi
  - lokaler: []                 # the pages of lokaler, at the top
  - structure:
    - href: valkretsar
    - title: Valkretsar
    - valdistrikt: []           # the pages of valdistrikt, below valkretsar
```

The pages are the same wherever they are used, with their `title`, `icon`, `requires` and `asked`. A structure cannot be called as a key of a page (`href`, `title`, `icon`, `color`, `structure`, `requires`, `asked`, `open`), and structures that use each other in a circle are stopped with a warning. `meta/structures` shows where one is used: `↳ lokaler`.

```yaml
# persons.yaml – anything you like besides id
- person:
  - id: '2'
  - namn:
    - fnamn: Tvåan
```

```yaml
# components.yaml
- component:
  - id: layout
  - main:
    - page: []
```

A key that occurs more than once becomes a list (`structure` is always a list). An empty value can be `true`, as in `- rm: true`.

## Logging in

Every page can be seen without logging in. A page that needs something, e.g. a logged in user, says so in the structure with `requires` (a condition, inherited by the pages below it); while it does not hold, the login page is shown instead:

```yaml
- structure:
  - href: om-mig
  - requires: provided.axiom.logged-in
```

What logged in means is up to the site. Here it is an axiom, true while the person has a personnummer, so the person `O` is not logged in:

```yaml
- axiom:
  - id: logged-in
  - when: provided.user.personnummer
```

The login page is an ordinary page:

```yaml
- per:
  - persons[p]:
    - button:
      - to: asked.user
      - value: '{p.id}'
      - go: '{return_page}'
      - text: '{p.namn.komplett}'
```

Log out by switching to the person who is not logged in: `to: asked.user`, `value: O`.

## Sharing the screen with the panel

Where there is room, the open panel takes its part of the screen and the site moves over: `<html>` gets the class `promising-split` and `--promising-split`, the panel's width. Something fixed that should keep to the site, like a menu, can use it:

```css
.menu-panel {
  position: fixed;
  left: max(0px, (100% - var(--promising-split, 0px) - var(--site-width)) / 2);
  width: min(var(--site-width), 100% - var(--promising-split, 0px));
}
```

## Colours

The nearest `color` in the structure is set as `--page-color` on `<html>`, and the nearest `icon` becomes the favicon.
