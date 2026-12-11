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
- **Not over what was given:** a link or the back button that gives `karta.…` in the address goes there, not to the filter.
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
  - name: visa
  - title: Jag vill helst se
  - options: Listor, Kartor
  - value: Listor
```

| | |
|---|---|
| `name` | `asked.filter.<name>` |
| `title` | the label; the name without it |
| `value` | what it starts with, before anyone changes it; empty without it |
| `in` | the choices, from a source in `meta/data.yaml`: areas give their id and name, a list its `key` (joined by `-`) and `name` |
| `options` | the choices as they are, `Ja, Nej`, or with a label each: `- options: [ - tabell: Tabell, - karta: Karta ]`; a text field without `in` or `options` |
| `within` | only the choices in what another filter is: kommuner whose `Länskod` (the `key` of the source `län`) is `filter.län`. It names a filter that is also a source. When that filter changes, this one is let go |
| `none` | the text of choosing none (`–`) |
| `reset` | the button back to `value`, shown when it is something else (`↺`) |
| `as` | `buttons`: a button per choice instead of a list |

The page with the entries is `config.filter_page` in `model.yaml` (`filter`), loaded when the site starts whatever the structure; the entries are read from every page loaded, so the filter has its values before one has been to the page that has them. The address holds only what differs from `value`; one emptied is `filter.visa=none`.

## Changing it on a page, for a while

The same name with `to:` changes the page's own parameter instead, not the filter. Its title, choices and the rest come from the filter's entry. The vallokaler page shows the table, the map or both, starting with what the filter says:

```yaml
# structures.yaml
- asked:
  - valdistrikt
  - öppen
  - visa: filter.visa
```

```yaml
# pages/vallokaler.yaml
- filter:
  - name: visa
  - to: asked.visa
  - as: buttons
- if:
  - asked.visa in (karta, båda):
    - map: …
  - else:
    - funneling-table: …
```

## Later

Where the filter is given from is open: a test person, a dimension or a role could bring values of their own. For now they are set on the filter page.
