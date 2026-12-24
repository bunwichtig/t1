// Nummernkreise mit frei konfigurierbarem Schema.
//
// Platzhalter:
//   {P}      Präfix der Belegart          {F}   Filial-/Mandantenkürzel
//   {JJJJ}   Jahr vierstellig             {JJ}  Jahr zweistellig
//   {MM}     Monat                        {TT}  Tag
//   {KD}     Kundennummer                 {OB}  Objektnummer (nur Ziffern/Buchstaben)
//   {N:5}    laufende Nummer, 5-stellig mit Nullen (ohne :x ungepolstert)
//   {PZ}     Prüfziffer 0–9, Luhn (Mod 10) über alle Ziffern links davon
//   {PZA}    Prüfzeichen 0–9/A–Z, ISO 7064 Mod 37,36 über alle Buchstaben/Ziffern links davon
//
// Beispiel "{P}{F}-{JJ}{MM}-{N:5}{PZA}" → "RESN-2612-00042K"
// Zähler: je Belegart und (bei reset "jahr") je Jahr, Schlüssel "RE|2026"; bei reset "nie" "RE".

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function luhn(digits) {
  const d = digits.replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let x = Number(d[d.length - 1 - i]);
    if (i % 2 === 0) { x *= 2; if (x > 9) x -= 9; }
    sum += x;
  }
  return String((10 - (sum % 10)) % 10);
}

/** ISO/IEC 7064 Mod 37,36 (Hybridverfahren) – Eingabe und Prüfzeichen alphanumerisch */
export function mod3736(s) {
  const M = 36, chars = s.toUpperCase().replace(/[^0-9A-Z]/g, '');
  let p = M;
  for (const c of chars) {
    let t = (p + ALNUM.indexOf(c)) % M; if (t === 0) t = M;
    p = (t * 2) % (M + 1);
  }
  return ALNUM[(M + 1 - p) % M];
}
export const pruefeMod3736 = s => { const c = s.toUpperCase().replace(/[^0-9A-Z]/g, ''); return mod3736(c.slice(0, -1)) === c.slice(-1); };
export const pruefeLuhn = s => { const d = s.replace(/\D/g, ''); return luhn(d.slice(0, -1)) === d.slice(-1); };

export function zaehlerKey(art, datum) {
  return art.reset === 'nie' ? art.id : `${art.id}|${(datum || '').slice(0, 4)}`;
}

/** Baut eine Nummer aus Schema + Kontext. ctx: {praefix, datum, filiale, kundennr, objektnr, zaehler} */
export function formatNummer(schema, ctx) {
  const [y, m, d] = (ctx.datum || '2000-01-01').split('-');
  let out = '';
  const re = /\{(\w+)(?::(\d+))?\}/g;
  let last = 0, mt;
  while ((mt = re.exec(schema))) {
    out += schema.slice(last, mt.index); last = re.lastIndex;
    const [, k, w] = mt;
    switch (k) {
      case 'P': out += ctx.praefix || ''; break;
      case 'F': out += ctx.filiale || ''; break;
      case 'JJJJ': out += y; break;
      case 'JJ': out += y.slice(2); break;
      case 'MM': out += m; break;
      case 'TT': out += d; break;
      case 'KD': out += ctx.kundennr || ''; break;
      case 'OB': out += String(ctx.objektnr || '').replace(/[^0-9A-Za-z]/g, ''); break;
      case 'N': out += w ? String(ctx.zaehler).padStart(Number(w), '0') : String(ctx.zaehler); break;
      case 'PZ': out += luhn(out); break;
      case 'PZA': out += mod3736(out); break;
      default: out += mt[0]; // unbekannt: stehen lassen, fällt in der Vorschau auf
    }
  }
  return out + schema.slice(last);
}

/** Warnungen zu einem Nummernschema, das früher oder später doppelte Nummern erzeugt. */
export function pruefeSchema(art, belegarten) {
  const s = art.schema || '', w = [];
  if (!/\{N(:\d+)?\}/.test(s)) w.push('Die laufende Nummer {N} fehlt, jede Nummer käme doppelt vor.');
  if (art.reset !== 'nie' && !/\{JJ(JJ)?\}/.test(s)) w.push('Der Zähler beginnt jedes Jahr neu, aber das Jahr {JJ} fehlt. Ab dem zweiten Jahr kämen Nummern doppelt vor.');
  const fest = a => (a.schema || '').replaceAll('{P}', a.praefix || '');
  const gleich = belegarten.find(a => a !== art && fest(a) === fest(art));
  if (gleich) w.push(`Gleiches Präfix und Schema wie „${gleich.name}“, die Nummern würden sich überschneiden.`);
  return w;
}

/** Liefert die nächste Nummer (ohne zu speichern). */
export function naechsteNummer(cfg, artId, ctx) {
  const art = cfg.belegarten.find(a => a.id === artId);
  const key = zaehlerKey(art, ctx.datum);
  const next = (cfg.zaehler?.[key] || 0) + 1;
  return { nr: formatNummer(art.schema, { ...ctx, praefix: art.praefix, zaehler: next }), key, next };
}
