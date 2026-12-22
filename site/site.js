/*

Minasidor: our site built on promising. Everything about elections lives here,
the system itself knows nothing about them.

Values computed before every render, in provided:
  datum-text        "Fredag, den 1 mars 2026"
  fokus-val         the nearest election the user can vote in, -14 to +365 days away
  fokus-val-datum   its date
  dagar-till-val    whole days left, null on or after election day
  val-dagar-text    "12 dagar kvar till", "Valdagen är idag —" or null

Pretend services, called from forms with call: (docs/services.md):
  folkbokföring     a personnummer → the test person whose id is its day

*/

(() => {

  'use strict';

  const DAYS = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];
  const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const FOCUS_TYPES = ['rd', 'rf', 'kf', 'eu', 'st'];
  const DAY = 86400000;

  // The valtillfällen, from data/valtillfällen.json (made by ../valgeografi): loaded once, and
  // the first page waits for it, since the axioms count the days to the election in focus
  const VALTILLFÄLLEN = 'valtillfällen.json';
  let asked = false;
  function valtillfällen ()
  {
    const list = Promising.json?.loaded[VALTILLFÄLLEN];
    if (list) return list;
    if (!asked && Promising.json) {
      asked = true;
      Promising.waitFor(Promising.json(VALTILLFÄLLEN));
    }
    return [];
  }

  // The nearest election, within -14 to +365 days, of a type the user may vote in
  function focusElection (model, list, now)
  {
    const rights = model.provided.user?.rösträtt || {};
    let best = null;
    for (const v of list) {
      const days = (new Date(v.valdag).getTime() - now) / DAY;
      if (days < -14 || days > 365) continue;
      const kinds = (v.valtyper || []).map(t => String(t.kod).toLowerCase());
      if (!kinds.some(t => FOCUS_TYPES.includes(t)) || !kinds.some(t => rights[t])) continue;
      if (!best || Math.abs(days) < Math.abs(best.days)) {
        best = { datum: v.valdag, typer: Object.fromEntries(kinds.map(t => [t, true])), kod: v.kod, days };
      }
    }
    return best;
  }

  Promising.derive(model => {
    const p = model.provided;
    const time = new Date(p.time);
    const now = time.getTime();
    p['datum-text'] = `${DAYS[time.getDay()]}, den ${time.getDate()} ${MONTHS[time.getMonth()]} ${time.getFullYear()}`;

    // Every valtillfälle, with whether it is to come, today or done, as of the time chosen
    const list = valtillfällen();
    const today = [time.getFullYear(), time.getMonth() + 1, time.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    p.valtillfällen = list.map(v => ({
      ...v,
      läge: v.valdag > today ? 'kommande' : v.valdag === today ? 'idag' : 'genomfört',
      'läge-text': v.valdag > today ? 'Kommande' : v.valdag === today ? 'Valdag idag' : 'Genomfört',
    }));

    const focus = focusElection(model, list, now);
    p['fokus-val'] = focus && { datum: focus.datum, typer: focus.typer, kod: focus.kod };
    p['fokus-val-datum'] = focus?.datum ?? null;

    const days = focus ? Math.ceil((new Date(focus.datum).getTime() - now) / DAY) : null;
    p['dagar-till-val'] = days > 0 ? days : null;
    p['val-dagar-text'] = days > 0 ? `${days} ${days === 1 ? 'dag' : 'dagar'} kvar till`
      : days === 0 ? 'Valdagen är idag —'
      : null;
  });

  // Pretend services, see docs/services.md

  // Folkbokföringen: the day in a personnummer points out the test person, 01 → Ettan, 23 → Tjugotrean
  // Only test persons' numbers are ever kept: a real personnummer that was typed is swapped for
  // the test person's, in the answer's sent, the field that shows it and meta/services
  Promising.service('folkbokföring', ({ personnummer = '' }) => {
    const nr = String(personnummer).trim().replace('-', '');
    if (!/^(19|20)?\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{4}$/.test(nr)) throw new Error('Felaktigt personnummer');
    const day = Number(nr.slice(-6, -4));
    return Promising.persons.find(p => Number(p.id) === day) ?? null;
  }, {
    about: 'Folkbokföringen: personnumrets dag pekar ut testpersonen, 01 är Ettan, 23 Tjugotrean. Bara testpersonens personnummer sparas.',
    keep: (data, person, error) => ({ ...data, personnummer: person ? person.personnummer : error ? data.personnummer : '' }),
  });

  Promising.start({ root: '#app', backend: '../system/api.php' });

})();
