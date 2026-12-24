// Monatsplan für regelmäßige Vertragspositionen: Wiederholungsregel → Termine → Monatsmenge.
//
// position.plan = {
//   stufen: [{ ab, art, …, menge }],   // Regel ab einem Monat ("2027-03"); die erste gilt von Anfang an (ab: "")
//   monate: { "2027-02": { einsaetze, menge } }   // Ausnahmen, gelten nur in diesem Monat
// }
// Arten einer Stufe:
//   pauschal   festes Intervall der Position (Durchschnitt, z. B. 13 Einsätze)
//   fest       gleiche Anzahl jeden Monat { anzahl }
//   woche      alle n Wochen an Wochentagen { alle, tage, start }
//   gerade / ungerade   in geraden bzw. ungeraden Kalenderwochen { tage }
//   monat      alle n Monate { alle, start, modus: 'wochentag', nte: [1…5, -1], tage } oder { modus: 'tag', monatstag }
// Wochentage 1 = Montag … 7 = Sonntag, nte -1 = letzter im Monat. menge null = Menge der Position.
// Ohne plan rechnet die Position wie bisher pauschal mit ihrem Intervall.
import { r2, num, byId, monthEnd, today, clone } from './util.js';
import { zaehlt, zeilenSumme } from './calc.js';

export const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const TAGE_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const MONATE_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const monatName = ym => `${MONATE_LANG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

// ---------- Kalender (immer UTC, damit die Sommerzeit nichts verschiebt) ----------
const tagNr = iso => Math.round(Date.parse(iso + 'T00:00:00Z') / 864e5);
export const wochentag = iso => (tagNr(iso) + 3) % 7 + 1; // 1.1.1970 war ein Donnerstag
const wochenNr = iso => Math.floor((tagNr(iso) + 3) / 7);  // fortlaufend, Wechsel am Montag
/** Kalenderwoche nach ISO 8601 (die Woche gehört zum Jahr ihres Donnerstags) */
export function kalenderwoche(iso) {
  const donnerstag = tagNr(iso) - wochentag(iso) + 4, jahr = new Date(donnerstag * 864e5).getUTCFullYear();
  return Math.floor((donnerstag - tagNr(`${jahr}-01-01`)) / 7) + 1;
}
const monatNr = ym => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
export const monatPlus = (ym, n) => { const m = monatNr(ym) + n; return `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`; };
const ganzAb1 = v => Math.max(1, Math.floor(Number(v)) || 1);

// ---------- Laufzeit ----------
const beginn = a => a?.von || a?.datum || '';
/** Liegt der Monat (ganz oder teilweise) in der Laufzeit des Auftrags? */
export const imVertrag = (a, ym) => (!beginn(a) || beginn(a) <= monthEnd(ym)) && (!a?.bis || a.bis >= ym + '-01');

// ---------- Regel → Termine ----------
export const hatTermine = s => ['woche', 'gerade', 'ungerade', 'monat'].includes(s.art);
export const vollstaendig = s => s.art === 'monat' && s.modus === 'tag' ? s.monatstag >= 1 && s.monatstag <= 31
  : s.art === 'monat' ? !!(s.tage?.length && s.nte?.length) : s.art === 'fest' ? Number(s.anzahl) >= 0 && s.anzahl !== null && s.anzahl !== ''
  : !hatTermine(s) || !!s.tage?.length;

function passt(s, iso, start) {
  if (iso < start) return false;
  if (s.art === 'monat') {
    if ((monatNr(iso) - monatNr(start)) % ganzAb1(s.alle)) return false;
    const tag = Number(iso.slice(8)), letzter = Number(monthEnd(iso.slice(0, 7)).slice(8));
    if (s.modus === 'tag') return tag === Math.min(ganzAb1(s.monatstag), letzter); // der 31. wird im Februar zum 28./29.
    return !!s.tage?.includes(wochentag(iso)) && !!s.nte?.some(n => n === -1 ? tag + 7 > letzter : Math.ceil(tag / 7) === n);
  }
  if (!s.tage?.includes(wochentag(iso))) return false;
  if (s.art === 'woche') return (wochenNr(iso) - wochenNr(start)) % ganzAb1(s.alle) === 0;
  return (kalenderwoche(iso) % 2 === 0) === (s.art === 'gerade');
}

/** Alle Termine einer Stufe in einem Monat, begrenzt auf die Laufzeit des Auftrags */
export function termine(s, a, ym) {
  if (!hatTermine(s)) return [];
  const von = beginn(a), start = s.start || von || '2024-01-01', liste = [];
  for (let t = 1, n = Number(monthEnd(ym).slice(8)); t <= n; t++) {
    const iso = `${ym}-${String(t).padStart(2, '0')}`;
    if ((!von || iso >= von) && (!a?.bis || iso <= a.bis) && passt(s, iso, start)) liste.push(iso);
  }
  return liste;
}

// ---------- Stand eines Monats ----------
export const neuerPlan = () => ({ stufen: [{ ab: '', art: 'pauschal', menge: null }], monate: {} });
export const stufeFuer = (plan, ym) => plan.stufen.reduce((s, x) => x.ab <= ym ? x : s, plan.stufen[0]);
const proMonat = (p, cfg) => { const iv = byId(cfg.intervalle, p.intervallId); return iv ? Number(iv.proMonat) || 0 : 1; };

/** Was gilt in diesem Monat? { stufe, termine, einsaetze, menge, regel: {einsaetze, menge}, geaendert: {einsaetze, menge} } */
export function monatsStand(p, a, ym, cfg) {
  const plan = p.plan || neuerPlan(), stufe = stufeFuer(plan, ym), x = plan.monate?.[ym] || {}, im = imVertrag(a, ym), liste = im ? termine(stufe, a, ym) : [];
  const regel = {
    einsaetze: !im ? 0 : hatTermine(stufe) ? liste.length : stufe.art === 'fest' ? Number(stufe.anzahl) || 0 : proMonat(p, cfg),
    menge: Number(stufe.menge ?? p.menge) || 0
  };
  const geaendert = { einsaetze: im && x.einsaetze != null, menge: im && x.menge != null };
  return { stufe, termine: liste, regel, geaendert, einsaetze: geaendert.einsaetze ? Number(x.einsaetze) : regel.einsaetze, menge: geaendert.menge ? Number(x.menge) : regel.menge };
}
export const monatsMenge = st => r2(st.menge * st.einsaetze);

// ---------- Ändern ----------
/** Ausnahme nur für einen Monat; wert null nimmt sie zurück. feld: 'einsaetze' | 'menge' */
export function setzeMonat(plan, ym, feld, wert) {
  const x = { ...plan.monate[ym] };
  if (wert == null) delete x[feld]; else x[feld] = wert;
  if (Object.keys(x).length) plan.monate[ym] = x; else delete plan.monate[ym];
}
/** Neue Stufe ab einem Monat, als Kopie der bis dahin geltenden. Gibt ihren Index zurück. */
export function neueStufe(plan, ym) {
  let i = plan.stufen.findIndex(s => s.ab === ym);
  if (i < 0) { plan.stufen.push({ ...clone(stufeFuer(plan, ym)), ab: ym }); plan.stufen.sort((a, b) => a.ab.localeCompare(b.ab)); i = plan.stufen.findIndex(s => s.ab === ym); }
  return i;
}
/** Wert ab einem Monat dauerhaft ändern. Spätere Regeln und Ausnahmen für dasselbe Feld werden ersetzt. */
export function setzeAb(plan, ym, feld, wert) {
  const i = neueStufe(plan, ym), s = plan.stufen[i];
  if (feld === 'menge') plan.stufen.slice(i).forEach(x => x.menge = wert);
  else { plan.stufen[i] = { ab: s.ab, art: 'fest', anzahl: wert, menge: s.menge }; plan.stufen.length = i + 1; }
  Object.keys(plan.monate).filter(m => m >= ym).forEach(m => setzeMonat(plan, m, feld, null));
}
/** Ein Plan, der nichts anderes sagt als das Intervall der Position, wird nicht gespeichert. */
export const planOderNichts = plan => plan.stufen.length === 1 && plan.stufen[0].art === 'pauschal' && plan.stufen[0].menge == null && !Object.keys(plan.monate).length ? null : plan;

// ---------- Text ----------
const und = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} und ${l[l.length - 1]}` : l[0] || '';
export function beschreibe(s, p, cfg) {
  if (s.art === 'fest') return `${num(s.anzahl)} ${Number(s.anzahl) === 1 ? 'Einsatz' : 'Einsätze'} im Monat`;
  if (s.art === 'pauschal') return byId(cfg.intervalle, p.intervallId)?.name || 'einmal im Monat';
  if (!vollstaendig(s)) return 'noch nicht vollständig';
  const n = ganzAb1(s.alle), tage = [...(s.tage || [])].sort(), monate = n > 1 ? `alle ${n} Monate ` : '';
  if (s.art === 'monat' && s.modus === 'tag') return `${n > 1 ? monate : 'jeden Monat '}am ${s.monatstag}.`;
  if (s.art === 'monat') {
    const nte = [...s.nte].sort((a, b) => (a < 0) - (b < 0) || a - b).map(x => x < 0 ? 'letzten' : x + '.');
    return `${monate}am ${und(nte)} ${und(tage.map(t => TAGE[t - 1]))} im Monat`;
  }
  const t = und(tage.map(x => tage.length > 2 ? TAGE_KURZ[x - 1] : TAGE[x - 1]));
  return s.art === 'woche' ? `${n > 1 ? `alle ${n} Wochen` : 'jede Woche'} ${t}` : `in ${s.art === 'gerade' ? 'geraden' : 'ungeraden'} Wochen ${t}`;
}

// ---------- Abrechnung und Planwerte ----------
/**
 * Vertragspositionen → Monatsmengen für die Monatsrechnung (Menge je Einsatz × Einsätze).
 * Positionen, die laut Plan in diesem Monat nicht anfallen, entfallen samt leer gewordenem Titel und Zwischensumme.
 */
export function monatsPositionen(positionen, a, ym, cfg) {
  const liste = [];
  let weg = false;
  for (const { plan, ...p } of positionen) {
    if (p.typ !== 'artikel' || (!plan && !p.intervallId)) { liste.push(p); continue; }
    const st = monatsStand({ ...p, plan }, a, ym, cfg), menge = monatsMenge(st);
    if (plan && !menge) { weg = true; continue; }
    const iv = byId(cfg.intervalle, p.intervallId), einh = byId(cfg.einheiten, p.einheitId)?.name || '';
    const pauschal = st.stufe.art === 'pauschal' && !st.geaendert.einsaetze;
    const zusatz = pauschal ? (iv && iv.id !== 'monatlich' && iv.id !== 'einmalig' ? `${num(st.menge)} × ${iv.name}` : '')
      : st.einsaetze !== 1 ? `${num(st.einsaetze)} Einsätze × ${num(st.menge)} ${einh}`.trim() : '';
    liste.push({ ...p, menge, langtext: [p.langtext, zusatz && `(${zusatz})`].filter(Boolean).join(' ') });
  }
  if (!weg) return liste;
  const abschnittBis = (i, stop) => { for (let j = i + 1; j < liste.length && !stop(liste[j]); j++) if (liste[j].typ === 'artikel') return true; return false; };
  const abschnittVor = i => { for (let j = i - 1; j >= 0 && !['titel', 'zwischensumme'].includes(liste[j].typ); j--) if (liste[j].typ === 'artikel') return true; return false; };
  return liste.filter((p, i) => p.typ === 'titel' ? abschnittBis(i, x => x.typ === 'titel') : p.typ === 'zwischensumme' ? abschnittVor(i) : true);
}

/** Geplante Zeilen eines Vertrags in einem Monat, gerechnet wie die Monatsrechnung: [{ p, wert }] */
export const geplant = (a, ym, cfg) => !imVertrag(a, ym) ? []
  : monatsPositionen(a.positionen, a, ym, cfg).filter(zaehlt).map(p => ({ p, wert: zeilenSumme(p) }));

/** Monatswert eines Vertrags (netto). Positionen mit Plan zählen mit dem Schnitt der nächsten 12 Monate der Laufzeit. */
export function monatswert(a, cfg, heute = today()) {
  const erster = [heute.slice(0, 7), beginn(a).slice(0, 7)].sort()[1];
  const monate = Array.from({ length: 12 }, (_, i) => monatPlus(erster, i)).filter(m => imVertrag(a, m));
  return a.positionen.filter(zaehlt).reduce((t, p) => {
    if (!p.plan) return t + p.menge * (byId(cfg.intervalle, p.intervallId)?.proMonat || 1) * p.preis * (1 - (p.rabatt || 0) / 100);
    return t + (monate.length ? monate.reduce((s, m) => s + zeilenSumme({ ...p, menge: monatsMenge(monatsStand(p, a, m, cfg)) }), 0) / monate.length : 0);
  }, 0);
}
