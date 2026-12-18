# The filter

The filter is what one wants to see, the same on every page: a kommun, a län, maps rather than lists. It is `asked.filter` in the model, a global parameter like `dimension`, so it goes along to every page and is in the address: `?page=karta&filter.kommun=1080`. A link carries it.

## Where pages start

A page's own parameters can start from the filter. Where the structure declares them, an entry says where each starts:

```yaml
- structure:
  - href: karta
  - title: Karta
  - asked:
    - karta
    - karta.län: filter.län
    - karta.kommuner: filter.kommun
```

- **Arriving:** `asked.karta.län` is set from `asked.filter.län`, and `asked.karta.kommuner` from `asked.filter.kommun`, when they have a value.
- **For a while:** changed on the page (another kommun on the map), it lasts while one is on the page and the pages below it that share the parameter.
- **Leaving:** the parameter is gone as before, and the next time one arrives it starts from the filter again.
- **Only when:** `- when:` beside `from:` starts the parameter from the filter only when that holds: `- karta.kommuner: [ - from: filter.kommun, - when: asked.filter.fokus == kommuner ]`.
- **Not over what was given:** a link or the back button that gives `karta.…` in the address goes there, not to the filter.
- **Looked up:** a filter's value can be made into what the page needs, from a source. A table that opens rows by name (`Blekinge län`), when the filter has the code (`10`):

  ```yaml
  - asked:
    - öppen
    - öppen.LÄN:
      - from: filter.län
      - in: vallokaler
      - as: LÄN
    - öppen.KOMMUN:
      - from: filter.kommun
      - in: vallokaler
      - as: KOMMUN
  ```

  The first item of `in` that lies in the filter's area gives its field `as`. Which area an item lies in is what the source's `areas:` in `meta/data.yaml` says, for the layer the filter chooses from (`filter.län` has `- in: län`). Without `areas:` for it, `- match: LÄNSKOD, KOMMUNKOD` names the fields whose values joined are the filter's value.
- **The pages need not know:** they read `asked.karta` as before. A page can also read the filter itself: `- if: [ - asked.filter.visa == Kartor: … ]`.

## The filter page

Each `- filter:` entry on a page is one value of the filter, with a field to change it. Changed there, it is changed for good (for as long as the address has it).

```yaml
- filter:
  - name: län
  - title: Län
  - in: län
  - none: Hela landet
- filter:
  - name: kommun
  - title: Kommun
  - in: kommuner
  - within: län
- filter:
  - name: sök
  - title: Sök
  - placeholder: Ett namn, eller en del av det
- filter:
  - name: visa
  - title: Visa
  - options:
    - tabell: Tabell
    - karta: Karta
    - sök: Sök
  - value: tabell,sök
  - as: buttons
  - multiple: true
```

| | |
|---|---|
| `name` | `asked.filter.<name>` |
| `title` | the label; the name without it |
| `value` | what it starts with, before anyone changes it; empty without it |
| `in` | the choices, from a source in `meta/data.yaml`: areas give their id and name, a list its `key` (joined by `-`) and `name` |
| `options` | the choices as they are, `Ja, Nej`, or with a label each: `- options: [ - tabell: Tabell, - karta: Karta ]`; a text field without `in` or `options` |
| `from` | where it starts for the person logged in: `user.röstlängdsnr.kommun`. Logging in, or out, starts it anew |
| `within` | only the choices in what another filter is: kommuner whose `Länskod` (the `key` of the source `län`) is `filter.län`. It names a filter that is also a source. When that filter changes, this one is let go |
| `reset` | the button back to `value`, shown when it is something else (`↺`) |
| `as` | `buttons`: a button per choice instead of a list |
| `multiple` | with `buttons`: each choice on or off, any of them; the value is those on, in the order of the choices, with commas: `tabell,sök` (`asked.visa in (karta)` asks for one) |
| `placeholder` | a text field's text while it is empty |
| `hidden` | `true`: no field, only the value (e.g. from the person logged in) |
| `none` | the text of choosing none, or `false` for no such choice |

A filter with `hidden: true` has no field, only its value. A choice's label can name another filter's value by its name in braces, and is left out while that filter has none. The filter page keeps one's län and kommun from the person logged in, hidden, and offers them as a geographic focus, with how the rest is seen:

```yaml
- filter:
  - name: kommun
  - in: kommuner
  - within: län
  - from: user.röstlängdsnr.kommun
  - hidden: true
- filter:
  - name: fokus
  - title: Geografiskt fokus
  - options:
    - av: Av
    - län: 'Mitt län: {län}'
    - kommuner: 'Min kommun: {kommun}'
  - value: kommuner
  - none: false
- filter:
  - name: utanför
  - title: Utanför geografiskt fokus
  - options:
    - solo: Dolt
    - spotlight: Undanstoppat
    - beacon: Nedtonat
  - value: beacon
  - none: false
```

`none: false` leaves out the choice of none. Not logged in, there is no län or kommun, so only Av is offered (and shown chosen). The focus's values are the map's layers: the map reads `home` down to that layer (`home-until: asked.filter.fokus`) and `around: asked.filter.utanför` ([map.md](map.md)), and the structure starts `karta.län` when the focus is `län` or `kommuner`, `karta.kommuner` when it is `kommuner`. Dolt: the län or kommun is all there is. Undanstoppat: one comes straight to it, and down to its level only the way in is seen, nothing beside it; the rest is reached by the rows above (Hela landet opens all the län). Nedtonat: one comes straight to it, and all else is shaded and can be chosen at once.

The page with the entries is `config.filter_page` in `model.yaml` (`filter`), loaded when the site starts whatever the structure; the entries are read from every page loaded, so the filter has its values before one has been to the page that has them. The address holds only what differs from `value`; one emptied is `filter.visa=none`.

## Changing it on a page, for a while

The same name with `to:` changes the page's own parameter instead, not the filter. Its title, choices and the rest come from the filter's entry. The vallokaler page shows the table, the map and the search field, any of them, starting with what the filter says, and the search starts with the filter's text:

```yaml
# structures.yaml
- asked:
  - valdistrikt
  - karta
  - karta.län: filter.län
  - karta.kommuner: filter.kommun
  - visa: filter.visa
  - sök: filter.sök
```

```yaml
# pages/vallokaler.yaml
- filter:
  - name: visa
  - to: asked.visa
  - as: buttons
- map:
  - search: asked.sök
  - legend-if: asked.visa in (tabell)
  - map-if: asked.visa in (karta)
  - search-if: asked.visa in (sök)
  - …
```

## Later

Where the filter is given from is open: a test person, a dimension or a role could bring values of their own. For now they are set on the filter page.
