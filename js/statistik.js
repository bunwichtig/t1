// Statistiken der Übersicht: Auswertung der Belege/Verträge und das Fenster dazu.
// Umsatz pro Monat = festgeschriebene Rechnungen (netto, nach Rechnungsdatum) abzüglich Gutschriften.
import { esc, eur, dDE, today, nameOf, r2 } from './util.js';
import { kundenName } from './beleg.js';
import { zaehlt, zeilenSumme } from './calc.js';
import { MONATE_LANG, geplant, monatswert } from './plan.js';
import { badge, $, $$ } from './ui.js';

const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const WAS = [['geplant', 'Geplant'], ['berechnet', 'Berechnet'], ['bezahlt', 'Bezahlt']];
const summe = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
const ganz = n => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(n);
/** Achsenbeschriftung: große Beträge kurz, damit sie am Handy neben das Diagramm passen */
const achse = v => Math.abs(v) >= 1e6 ? `${new Intl.NumberFormat('de-DE').format(v / 1e6)} Mio.` : ganz(v);
const anzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

// ---------- Auswertung ----------
export const laufendeVertraege = db => db.auftraege.filter(a => a.art === 'vertrag' && a.statusId === 'aktiv');

/** Unbezahlte Rechnungen, älteste Fälligkeit zuerst */
export const offeneRechnungen = db => db.belege.filter(b => b.art === 'RE' && b.status === 'gebucht' && !b.bezahlt)
  .sort((a, b) => a.snapshot.zahlung.faellig.localeCompare(b.snapshot.zahlung.faellig));

/** Umsatzwirksame Belege als { b, netto }. Die Gutschrift zu einer stornierten Rechnung zählt nicht, sonst würde doppelt abgezogen. */
export function umsaetze(db) {
  const storniert = new Set(db.belege.filter(b => b.status === 'storniert').map(b => b.id));
  return db.belege.filter(b => b.status === 'gebucht' && (b.art === 'RE' || (b.art === 'GS' && !storniert.has(b.vorgaengerId))))
    .map(b => ({ b, netto: b.art === 'GS' ? -Math.abs(b.snapshot.summen.netto) : b.snapshot.summen.netto }));
}

/**
 * Alle Umsatzbuchungen eines Jahres, je Position und Leistungsmonat:
 * { was: 'geplant'|'berechnet'|'bezahlt', monat: 1–12, objektId, kundeId, auftragsart: 'vertrag'|'einzel', artikelId, artId, gruppeId, wert }
 * geplant   = Verträge nach Monatsplan und beauftragte Einzelaufträge im Monat der Ausführung
 * berechnet = umsatzwirksame Belege im Leistungsmonat (ohne Leistungsdatum: Rechnungsdatum); bezahlt = davon als bezahlt markiert
 * um: Ergebnis von umsaetze(db), falls es schon vorliegt
 */
export function buchungen(db, jahr, um = umsaetze(db)) {
  const liste = [], artikel = karte(db.artikel), objekte = karte(db.objekte), auftraege = karte(db.auftraege);
  const buche = (was, monat, objektId, kundeId, auftragsart, p, wert) => {
    if (!wert) return;
    const a = artikel.get(p.artikelId);
    liste.push({ was, monat, objektId, kundeId, auftragsart, artikelId: a?.id || '', artId: a?.artId || p.artId || 'leistung', gruppeId: a?.gruppeId || p.gruppeId || '', wert });
  };
  for (const a of db.auftraege) {
    const kundeId = objekte.get(a.objektId)?.kundeId || '';
    if (a.art === 'vertrag') {
      // erledigte Verträge zählen nur mit Enddatum, sonst liefen sie im Plan ewig weiter
      if (a.statusId !== 'aktiv' && !(a.statusId === 'erledigt' && a.bis)) continue;
      for (let m = 1; m <= 12; m++) geplant(a, `${jahr}-${String(m).padStart(2, '0')}`, db.config).forEach(({ p, wert }) => buche('geplant', m, a.objektId, kundeId, 'vertrag', p, wert));
    } else if (['aktiv', 'erledigt'].includes(a.statusId)) {
      const d = a.von || a.datum || '';
      if (d.startsWith(jahr)) a.positionen.filter(zaehlt).forEach(p => buche('geplant', Number(d.slice(5, 7)), a.objektId, kundeId, 'einzel', p, zeilenSumme(p)));
    }
  }
  for (const { b, netto } of um) {
    const d = b.leistungVon || b.datum; if (!d.startsWith(jahr)) continue;
    const vz = netto * b.snapshot.summen.netto < 0 ? -1 : 1; // Gutschriften mit positiven Beträgen ziehen ab
    const art = auftraege.get(b.auftragId)?.art === 'vertrag' ? 'vertrag' : 'einzel', monat = Number(d.slice(5, 7));
    b.positionen.forEach((p, i) => {
      const z = b.snapshot.summen.zeilen[i]; if (!z?.zaehlt) return;
      buche('berechnet', monat, b.objektId, b.kundeId, art, p, vz * z.summe);
      if (b.bezahlt) buche('bezahlt', monat, b.objektId, b.kundeId, art, p, vz * z.summe);
    });
  }
  return liste;
}

const karte = list => new Map(list.map(x => [x.id, x]));
const istLeistung = x => x.artId === 'leistung', istMaterial = x => !istLeistung(x);
/**
 * Wonach sich der Umsatz aufteilen lässt.
 * je(x, v): Schlüssel oder Liste von Schlüsseln einer Buchung · zeile(id, v): { name, zusatz, href } · nur: welche Buchungen zählen · v: Verzeichnisse, siehe verzeichnis()
 */
export const AUFTEILUNG = {
  kunde: { name: 'Kunde', je: x => x.kundeId, zeile: (id, v) => { const k = v.kunden.get(id); return { name: kundenName(k) || 'Ohne Kunde', zusatz: nameOf(v.config.kundengruppen, k?.gruppeId), href: k && '#/kunden/' + id }; } },
  kundengruppe: { name: 'Kundengruppe', je: (x, v) => v.kunden.get(x.kundeId)?.gruppeId || '', zeile: (id, v) => ({ name: nameOf(v.config.kundengruppen, id) || 'Ohne Kundengruppe', href: id && '#/kunden?gruppe=' + encodeURIComponent(id) }) },
  objekt: { name: 'Objekt', je: x => x.objektId, zeile: (id, v) => { const o = v.objekte.get(id); return { name: o?.bezeichnung || 'Ohne Objekt', zusatz: kundenName(v.kunden.get(o?.kundeId)), href: o && '#/objekte/' + id }; } },
  objektgruppe: { name: 'Objektgruppe', je: (x, v) => v.objekte.get(x.objektId)?.gruppeId || '', zeile: (id, v) => ({ name: nameOf(v.config.objektgruppen, id) || 'Ohne Objektgruppe', href: id && '#/objekte?objektgruppe=' + encodeURIComponent(id) }) },
  objektart: { name: 'Objektart', je: (x, v) => v.objekte.get(x.objektId)?.objektartId || '', zeile: (id, v) => ({ name: nameOf(v.config.objektarten, id) || 'Ohne Objektart' }) },
  marker: { name: 'Marker', je: (x, v) => { const m = v.objekte.get(x.objektId)?.marker; return m?.length ? m : ''; }, zeile: id => ({ name: id || 'Ohne Marker', href: id && '#/objekte?marker=' + encodeURIComponent(id) }),
    info: 'Ein Objekt mit mehreren Markern zählt bei jedem davon mit.' },
  leistung: { name: 'Leistung', nur: istLeistung, je: x => x.artikelId, zeile: artikelZeile, info: 'Hier zählen nur Leistungen. Material und Geräte haben eine eigene Auswertung.' },
  leistungsgruppe: { name: 'Leistungsgruppe', nur: istLeistung, je: x => x.gruppeId, zeile: (id, v) => ({ name: nameOf(v.config.artikelgruppen, id) || 'Ohne Leistungsgruppe', href: id && '#/objekte?gruppe=' + encodeURIComponent(id) }),
    info: 'Hier zählen nur Leistungen. Material und Geräte haben eine eigene Auswertung.' },
  material: { name: 'Material und Geräten', nur: istMaterial, je: x => x.artikelId, zeile: artikelZeile, info: 'Hier zählt alles, was keine Leistung ist: Material, Geräte und Fremdleistungen.' },
  // Steckt ein Gerät in einer Leistungsgruppe, steht hier stattdessen seine Artikelart
  materialgruppe: { name: 'Materialgruppe', nur: istMaterial, je: (x, v) => v.gruppen.get(x.gruppeId)?.artId === 'leistung' ? 'art:' + x.artId : x.gruppeId,
    zeile: (id, v) => ({ name: (id.startsWith('art:') ? nameOf(v.config.artikelarten, id.slice(4)) : nameOf(v.config.artikelgruppen, id)) || 'Ohne Materialgruppe' }), info: 'Hier zählt alles, was keine Leistung ist: Material, Geräte und Fremdleistungen.' },
  auftragsart: { name: 'Auftragsart', je: x => x.auftragsart, zeile: id => ({ name: id === 'vertrag' ? 'Verträge' : 'Einzelaufträge', href: '#/auftraege' }) },
  filiale: { name: 'Filiale', je: (x, v) => v.objekte.get(x.objektId)?.filialeId || '', zeile: (id, v) => ({ name: nameOf(v.config.filialen, id) || 'Ohne Filiale' }) }
};
function artikelZeile(id, v) {
  const a = v.artikel.get(id);
  return { name: a?.bezeichnung || 'Freie Positionen ohne Artikel', zusatz: a && (nameOf(v.config.artikelgruppen, a.gruppeId) || nameOf(v.config.artikelarten, a.artId)), href: a && '#/artikel/' + id };
}
const verzeichnis = db => ({ config: db.config, kunden: karte(db.kunden), objekte: karte(db.objekte), artikel: karte(db.artikel), gruppen: karte(db.config.artikelgruppen) });

/** Buchungen aufteilen: [{ id, name, zusatz, href, geplant, berechnet, bezahlt, monate }], größter Wert zuerst. monate: zwölfmal { geplant, berechnet, bezahlt } */
export function aufteilen(db, liste, nach) {
  const dim = AUFTEILUNG[nach], v = verzeichnis(db), zeilen = new Map();
  for (const x of liste) {
    if (dim.nur && !dim.nur(x)) continue;
    for (const k of [dim.je(x, v)].flat()) {
      let z = zeilen.get(k); if (!z) zeilen.set(k, z = { id: k, ...null3(), monate: MONATE.map(null3) });
      z[x.was] += x.wert; z.monate[x.monat - 1][x.was] += x.wert;
    }
  }
  return [...zeilen.values()].map(z => { z.monate.forEach(rund3); return { ...rund3(z), ...dim.zeile(z.id, v) }; })
    .sort((a, b) => Math.max(b.geplant, b.berechnet) - Math.max(a.geplant, a.berechnet) || a.name.localeCompare(b.name, 'de'));
}

// ---------- Bausteine ----------
const zahlen = list => `<dl class="st-zahlen">${list.map(([l, v, art = '']) => `<div class="${art}"><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const leer = t => `<p class="leer">${esc(t)}</p>`;
const balken = (wert, max, art = '') => `<span class="st-bahn">${wert > 0 && max > 0 ? `<i class="${art}" style="width:${wert / max * 100}%"></i>` : ''}</span>`;
const link = (href, text) => href ? `<a href="${esc(href)}">${esc(text)}</a>` : `<span>${esc(text)}</span>`;

const prozent = (teil, ganzes) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(teil / ganzes * 100) + ' %';
/** Lange Listen zeigen erst die größten Einträge, dazu Suchfeld und „Weitere anzeigen“. texte(x): durchsuchbarer Text · html(teil): die Einträge */
const SCHRITT = 25;
function langeListe(s, alle, texte, html) {
  let bis = SCHRITT;
  s.liste = (suche = '', mehr = false) => {
    const q = suche.trim().toLowerCase(), treffer = q ? alle.filter(x => texte(x).toLowerCase().includes(q)) : alle;
    bis = mehr ? bis + SCHRITT * 2 : SCHRITT;
    const rest = treffer.length - bis;
    return (treffer.length ? html(treffer.slice(0, bis)) : leer('Keine Treffer.')) +
      (rest > 0 ? `<p class="st-mehr"><button type="button" class="btn s ghost" data-mehr>Weitere anzeigen</button><span class="mut small">${ganz(bis)} von ${ganz(treffer.length)}</span></p>` : '');
  };
  return `${alle.length > SCHRITT ? `<input type="search" class="st-suche" placeholder="In ${ganz(alle.length)} Einträgen suchen …" aria-label="Liste durchsuchen" autocomplete="off">` : ''}<div class="st-treffer">${s.liste()}</div>`;
}

/** Säulen je Monat; Werte unter null (Gutschriften) gehen nach unten */
function saeulen(werte, jahr) {
  const groesste = Math.max(...werte.map(Math.abs), 1), roh = groesste / 4, zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map(f => f * zehner).find(s => s >= roh);
  const oben = Math.max(Math.ceil(Math.max(...werte) / schritt), 0) * schritt, unten = Math.min(Math.floor(Math.min(...werte) / schritt), 0) * schritt;
  const spanne = (oben - unten) || schritt, y = v => (v - unten) / spanne * 100;
  const linien = []; for (let v = unten; v <= oben + schritt / 2; v += schritt) linien.push(v);
  const top = werte.indexOf(Math.max(...werte));
  return `<div class="st-plot"><div class="st-raster" aria-hidden="true">${linien.map(v => `<div class="${Math.abs(v) < schritt / 2 ? 'null' : ''}" style="bottom:${y(v)}%"><span>${achse(v)}</span></div>`).join('')}</div>
    <div class="st-saeulen">${werte.map((v, i) => `<div class="st-saeule" tabindex="0" role="img" aria-label="${MONATE_LANG[i]} ${jahr}: ${eur(v)}">
      ${v ? `<i class="${v < 0 ? 'minus' : ''}" style="bottom:${y(Math.min(v, 0))}%;height:${Math.abs(v) / spanne * 100}%"></i>` : ''}
      ${i === top && v > 0 ? `<b style="bottom:${y(v)}%">${ganz(v)} €</b>` : ''}
      <span class="st-tip" style="bottom:${Math.min(y(Math.max(v, 0)), 78)}%"><strong>${eur(v)}</strong>${MONATE_LANG[i]} ${jahr}</span></div>`).join('')}</div></div>
    <div class="st-achse" aria-hidden="true">${MONATE.map(m => `<span>${m}</span>`).join('')}</div>`;
}

// ---------- Ansichten ----------
function ansichtMonate({ um: alle, jahr }) {
  const im = j => alle.filter(u => u.b.datum.startsWith(j)), um = im(jahr), vor = im(String(jahr - 1));
  const werte = MONATE.map((_, i) => summe(um.filter(u => Number(u.b.datum.slice(5, 7)) === i + 1), u => u.netto));
  if (!um.length) return leer(`Für ${jahr} gibt es noch keine festgeschriebenen Rechnungen.`);
  const n = um.filter(u => u.b.art === 'RE').length, g = um.length - n;
  return zahlen([[`Umsatz ${jahr} (netto)`, eur(summe(um, u => u.netto))], ['Rechnungen', n + (g ? ` und ${anzahl(g, 'Gutschrift', 'Gutschriften')}` : '')],
    ...(vor.length ? [[`Umsatz ${jahr - 1} (netto)`, eur(summe(vor, u => u.netto))]] : [])]) +
    `<h3>Umsatz pro Monat in Euro</h3>${saeulen(werte, jahr)}
    <details class="st-tab"><summary>Als Tabelle anzeigen</summary><table><thead><tr><th>Monat</th><th class="r">Umsatz netto</th></tr></thead><tbody>${werte.map((v, i) => `<tr><td>${MONATE_LANG[i]}</td><td class="r">${eur(v)}</td></tr>`).join('')}</tbody></table></details>
    <p class="mut small">Gezählt werden festgeschriebene Rechnungen nach Rechnungsdatum, abzüglich Gutschriften. Stornierte Belege und Entwürfe zählen nicht mit.</p>`;
}

const legende = `<ul class="st-legende">${WAS.map(([k, l]) => `<li><i class="${k}"></i>${l}</li>`).join('')}</ul>`;
const null3 = () => ({ geplant: 0, berechnet: 0, bezahlt: 0 });
const rund3 = z => { WAS.forEach(([k]) => { z[k] = r2(z[k]); }); return z; };
const werteVon = liste => { const z = null3(); for (const x of liste) z[x.was] += x.wert; return rund3(z); };
const jeMonat = liste => { const m = MONATE.map(null3); for (const x of liste) m[x.monat - 1][x.was] += x.wert; return m.map(rund3); };
const PLAN_INFO = 'Geplant sind laufende Verträge nach Monatsplan und beauftragte Einzelaufträge. Berechnet sind festgeschriebene Rechnungen abzüglich Gutschriften, bezahlt die davon als bezahlt markierten. Alles netto und im Monat der Leistung, nicht der Rechnung.';

/** Je Monat ein Rahmen für den Plan, darin gefüllt das Berechnete und davon kräftig das Bezahlte */
function planSaeulen(monate, jahr) {
  const max = Math.max(...monate.flatMap(m => [m.geplant, m.berechnet, m.bezahlt]), 1), roh = max / 4, zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map(f => f * zehner).find(s => s >= roh), oben = Math.ceil(max / schritt - 1e-9) * schritt;
  const h = v => Math.max(0, v) / oben * 100, linien = Array.from({ length: Math.round(oben / schritt) + 1 }, (_, i) => i * schritt);
  return `<div class="st-plot"><div class="st-raster" aria-hidden="true">${linien.map(v => `<div class="${v ? '' : 'null'}" style="bottom:${h(v)}%"><span>${achse(v)}</span></div>`).join('')}</div>
    <div class="st-saeulen">${monate.map((m, i) => `<div class="st-saeule" tabindex="0" role="img" aria-label="${MONATE_LANG[i]} ${jahr}: ${WAS.map(([k, l]) => `${l} ${eur(m[k])}`).join(', ')}">
      ${WAS.map(([k]) => m[k] > 0 ? `<i class="${k}" style="bottom:0;height:${h(m[k])}%"></i>` : '').join('')}
      <span class="st-tip" style="bottom:${Math.min(h(Math.max(m.geplant, m.berechnet)), 62)}%"><strong>${MONATE_LANG[i]} ${jahr}</strong>${WAS.map(([k, l]) => `<span><i class="${k}"></i>${l}<b>${eur(m[k])}</b></span>`).join('')}</span></div>`).join('')}</div></div>
    <div class="st-achse" aria-hidden="true">${MONATE.map(m => `<span>${m}</span>`).join('')}</div>`;
}

const planTabelle = monate => `<table><thead><tr><th>Monat</th>${WAS.map(([, l]) => `<th class="r">${l}</th>`).join('')}</tr></thead><tbody>${monate.map((m, i) => `<tr><td>${MONATE_LANG[i]}</td>${WAS.map(([k]) => `<td class="r">${eur(m[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const dreiBalken = (z, max) => WAS.map(([k, l]) => `<div class="st-drei"><span>${l}</span>${balken(z[k], max, k)}<b>${eur(z[k])}</b></div>`).join('');

function ansichtPlan({ jahr, buch }) {
  const liste = buch(jahr);
  if (!liste.length) return leer(`Für ${jahr} ist noch nichts geplant oder berechnet.`);
  const monate = jeMonat(liste), ges = werteVon(liste);
  return zahlen(WAS.map(([k, l]) => [`${l} ${jahr}`, eur(ges[k])])) + `<h3>Geplant, berechnet und bezahlt je Monat in Euro</h3>${legende}${planSaeulen(monate, jahr)}
    <details class="st-tab"><summary>Als Tabelle anzeigen</summary>${planTabelle(monate)}</details>
    <p class="mut small">${PLAN_INFO}</p>`;
}

const ansichtAufteilung = nach => s => {
  const { db, jahr, buch } = s, dim = AUFTEILUNG[nach], liste = buch(jahr).filter(dim.nur || (() => true)), titel = `<h3>Umsatz ${jahr} nach ${dim.name}</h3>`;
  if (!liste.length) return titel + leer(`Für ${jahr} ist hier noch nichts geplant oder berechnet.`);
  const zeilen = aufteilen(db, liste, nach), max = Math.max(...zeilen.flatMap(z => [z.geplant, z.berechnet, z.bezahlt]), 0), ges = werteVon(liste);
  const basis = ges.berechnet > 0 ? 'berechnet' : 'geplant'; // Anteil am berechneten Umsatz, ohne Rechnungen am Plan
  s.monate = id => { const z = zeilen.find(x => x.id === id); return planSaeulen(z.monate, jahr) + `<details class="st-tab"><summary>Als Tabelle anzeigen</summary>${planTabelle(z.monate)}</details>`; };
  return titel + zahlen(WAS.map(([k, l]) => [l, eur(ges[k])])) + legende + langeListe(s, zeilen, z => `${z.name} ${z.zusatz || ''}`, teil => `<ul class="st-liste st-auf">${teil.map(z => `<li>
      <div class="st-name"><div>${link(z.href, z.name)}${z.zusatz ? ` <span class="mut small">${esc(z.zusatz)}</span>` : ''}</div>${ges[basis] > 0 ? `<span class="st-anteil" title="Anteil am ${basis === 'berechnet' ? 'berechneten' : 'geplanten'} Umsatz">${prozent(z[basis], ges[basis])}</span>` : ''}</div>
      ${dreiBalken(z, max)}<details class="st-tab" data-monate="${esc(z.id)}"><summary>Je Monat</summary></details></li>`).join('')}</ul>`) +
    `<p class="mut small">Die Prozentzahl ist der Anteil am ${basis === 'berechnet' ? 'berechneten' : 'geplanten'} Umsatz. ${dim.info ? dim.info + ' ' : ''}${PLAN_INFO}</p>`;
};

/** Jahre nebeneinander. Verglichen werden nur abgeschlossene Monate, für die beide Jahre Rechnungen haben, sonst sähe ein angefangenes Jahr immer schlecht aus. */
export function jahresvergleich(jahre, buch, heute = today()) {
  const alle = [...jahre].sort().map(jahr => { const l = buch(jahr); return { jahr, ...werteVon(l), monate: jeMonat(l) }; });
  return alle.map((z, i) => {
    const vor = alle[i - 1]; if (Number(vor?.jahr) !== z.jahr - 1) return z;
    const gleich = z.monate.map((m, n) => n).filter(n => `${z.jahr}-${String(n + 1).padStart(2, '0')}` < heute.slice(0, 7) && z.monate[n].berechnet > 0 && vor.monate[n].berechnet > 0), su = j => summe(gleich, n => j.monate[n].berechnet);
    return gleich.length ? { ...z, vergleich: { monate: gleich.length, jetzt: su(z), vorher: su(vor), veraenderung: su(z) / su(vor) - 1 } } : z;
  }).reverse();
}
function ansichtJahre({ jahre, buch }) {
  const zeilen = jahresvergleich(jahre, buch).filter(z => z.geplant || z.berechnet), max = Math.max(...zeilen.flatMap(z => [z.geplant, z.berechnet, z.bezahlt]), 0);
  if (!zeilen.length) return leer('Es ist noch nichts geplant oder berechnet.');
  const text = z => { const v = z.vergleich, p = v && Math.round(v.veraenderung * 1000) / 10; return v ? `${p > 0 ? '+' : p < 0 ? '−' : ''}${new Intl.NumberFormat('de-DE').format(Math.abs(p))} % berechnet gegenüber ${z.jahr - 1}${v.monate < 12 ? ` (${anzahl(v.monate, 'vergleichbarer Monat', 'vergleichbare Monate')})` : ''}` : ''; };
  const mitUmsatz = zeilen.filter(z => z.berechnet).reverse();
  return `<h3>Jahre im Vergleich</h3>${legende}<ul class="st-liste st-auf">${zeilen.map(z => `<li><div class="st-name"><span>${z.jahr}</span>${text(z) ? `<span class="mut small">${text(z)}</span>` : ''}</div>${dreiBalken(z, max)}</li>`).join('')}</ul>
    ${mitUmsatz.length ? `<h3>Berechnet je Monat</h3><div class="tw"><table class="st-jahre"><thead><tr><th>Monat</th>${mitUmsatz.map(z => `<th class="r">${z.jahr}</th>`).join('')}</tr></thead><tbody>${MONATE_LANG.map((m, i) => `<tr><td>${m}</td>${mitUmsatz.map(z => `<td class="r">${z.monate[i].berechnet ? eur(z.monate[i].berechnet) : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    <p class="mut small">Die Veränderung zählt nur abgeschlossene Monate, für die beide Jahre Rechnungen haben. ${PLAN_INFO}</p>`;
}

function ansichtOffen(s) {
  const { db } = s, heute = today(), offen = offeneRechnungen(db), brutto = b => b.snapshot.summen.brutto;
  if (!offen.length) return leer('Alle Rechnungen sind bezahlt.');
  const tage = b => Math.round((Date.parse(heute) - Date.parse(b.snapshot.zahlung.faellig)) / 864e5);
  const ueber = offen.filter(b => tage(b) > 0);
  const stufen = [['Noch nicht fällig', -Infinity, 0], ['1 bis 14 Tage überfällig', 1, 14], ['15 bis 30 Tage überfällig', 15, 30], ['Über 30 Tage überfällig', 31, Infinity]]
    .map(([l, von, bis]) => { const x = offen.filter(b => tage(b) >= von && tage(b) <= bis); return { l, spaet: von > 0, wert: summe(x, brutto) }; });
  const max = Math.max(...stufen.map(x => x.wert));
  const faellig = b => { const t = tage(b); return t > 0 ? badge(`${anzahl(t, 'Tag', 'Tage')} überfällig`, 'rot') : t === 0 ? badge('heute fällig', 'gelb') : badge(`in ${anzahl(-t, 'Tag', 'Tagen')}`); };
  return zahlen([['Offen (brutto)', eur(summe(offen, brutto))], ['Davon überfällig', eur(summe(ueber, brutto)), ueber.length ? 'rot' : ''], ['Rechnungen', `${offen.length} offen, ${ueber.length} überfällig`]]) +
    `<h3>Offene Beträge nach Fälligkeit</h3><ul class="st-liste">${stufen.map(x => `<li><div class="st-zeile"><span>${x.l}</span>${balken(x.wert, max, x.spaet ? 'rot' : '')}<b>${eur(x.wert)}</b></div></li>`).join('')}</ul>
    <h3>Rechnungen</h3>${langeListe(s, offen, b => `${b.nr} ${b.snapshot.kunde?.name || ''}`, teil => `<div class="tw"><table class="list"><thead><tr><th>Fällig</th><th>Rechnung</th><th>Stand</th><th class="r">Betrag</th></tr></thead><tbody>${teil.map(b => `<tr><td>${dDE(b.snapshot.zahlung.faellig)}</td>
      <td><a href="#/belege/${esc(b.id)}">${esc(b.nr)}</a><div class="mut small">${esc(b.snapshot.kunde?.name || '')}</div></td><td>${faellig(b)}</td><td class="r">${eur(brutto(b))}</td></tr>`).join('')}</tbody></table></div>`)}
    <p><a href="#/belege?art=RE">Alle Rechnungen öffnen</a></p>`;
}

function ansichtVertraege(s) {
  const { db } = s, { objekte, kunden } = verzeichnis(db);
  const v = laufendeVertraege(db).map(a => { const o = objekte.get(a.objektId); return { a, o, k: kunden.get(o?.kundeId), wert: monatswert(a, db.config) }; }).sort((x, y) => y.wert - x.wert);
  if (!v.length) return leer('Es gibt keine laufenden Verträge.');
  const ges = v.reduce((s, x) => s + x.wert, 0);
  return zahlen([['Pro Monat (netto)', eur(ges)], ['Hochgerechnet pro Jahr', eur(ges * 12)], ['Laufende Verträge', ganz(v.length)]]) +
    `<h3>Vertragsvolumen pro Monat je Vertrag</h3>${langeListe(s, v, x => [x.a.titel, x.a.nr, kundenName(x.k), x.o?.bezeichnung].join(' '), teil => `<ul class="st-liste">${teil.map(x => `<li><div class="st-zeile">${link('#/auftraege/' + x.a.id, x.a.titel || x.a.nr)}${balken(x.wert, v[0].wert)}<b>${eur(x.wert)}</b></div>
      <p class="mut small">${esc([x.a.nr, kundenName(x.k), x.o?.bezeichnung].filter(Boolean).join(' · '))}${ges ? ` · ${prozent(x.wert, ges)} vom Gesamtvolumen` : ''}</p></li>`).join('')}</ul>`)}`;
}

/** Alle Auswertungen, nach Themen geordnet: [Thema, [[id, Name, Ansicht, ohneJahr]]] */
export const ANSICHTEN = [
  ['Umsatz', [['plan', 'Plan und Umsatz', ansichtPlan], ['monate', 'Rechnungen pro Monat', ansichtMonate], ['jahre', 'Jahresvergleich', ansichtJahre, true], ['auftragsart', 'Verträge und Einzelaufträge'], ['filiale', 'Filialen']]],
  ['Kunden', [['kunde', 'Kunden'], ['kundengruppe', 'Kundengruppen']]],
  ['Objekte', [['objekt', 'Objekte'], ['objektgruppe', 'Objektgruppen'], ['objektart', 'Objektarten'], ['marker', 'Marker']]],
  ['Leistung und Material', [['leistung', 'Leistungen'], ['leistungsgruppe', 'Leistungsgruppen'], ['material', 'Material und Geräte'], ['materialgruppe', 'Materialgruppen']]],
  ['Bestand', [['offen', 'Offene Rechnungen', ansichtOffen, true], ['vertraege', 'Laufende Verträge', ansichtVertraege, true]]]
].map(([thema, l]) => [thema, l.map(([id, name, html = ansichtAufteilung(id), ohneJahr = false]) => ({ id, name, html, ohneJahr }))]);

// ---------- Fenster ----------
/** Öffnet das Statistikfenster. Es hängt in root und verschwindet damit beim Seitenwechsel. */
export function statistikFenster(root, db, start = 'plan') {
  const jetzt = today().slice(0, 4), um = umsaetze(db), mitUmsatz = um.flatMap(({ b }) => [b.datum.slice(0, 4), (b.leistungVon || b.datum).slice(0, 4)]);
  const jahre = [...new Set([String(Number(jetzt) + 1), jetzt, ...mitUmsatz])].sort().reverse(); // nächstes Jahr für den Plan
  const fertig = new Map(), alle = ANSICHTEN.flatMap(([, l]) => l);
  // s: Stand des Fensters für die Ansichten. Buchungen eines Jahres werden nur einmal gerechnet, solange das Fenster offen ist.
  const s = { db, um, jahre, jahr: jetzt, buch: j => { if (!fertig.has(j)) fertig.set(j, buchungen(db, j, um)); return fertig.get(j); } };
  let aktiv = start, lauf = 0;
  const d = document.createElement('dialog'); d.className = 'stat'; d.setAttribute('aria-labelledby', 'st-titel');
  d.innerHTML = `<div class="st-kopf"><h2 id="st-titel">Statistiken</h2><label class="st-jahr">Jahr <select>${jahre.map(j => `<option${j === s.jahr ? ' selected' : ''}>${j}</option>`).join('')}</select></label>
      <button type="button" class="x" aria-label="Schließen">✕</button></div>
    <label class="st-wahl">Auswertung <select>${ANSICHTEN.map(([t, l]) => `<optgroup label="${t}">${l.map(a => `<option value="${a.id}">${a.name}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <div class="st-rumpf"><nav class="st-nav" aria-label="Auswertung wählen">${ANSICHTEN.map(([t, l]) => `<h3>${t}</h3>${l.map(a => `<button type="button" data-st="${a.id}">${a.name}</button>`).join('')}`).join('')}</nav>
    <div class="st-inhalt" role="region" aria-live="polite" tabindex="0"></div></div>`;
  const inhalt = $('.st-inhalt', d), fuelle = a => { s.liste = s.monate = null; inhalt.innerHTML = a.html(s); inhalt.removeAttribute('aria-busy'); };
  const zeige = () => {
    const a = alle.find(x => x.id === aktiv), nr = ++lauf;
    $$('[data-st]', d).forEach(b => b.toggleAttribute('aria-current', b.dataset.st === aktiv));
    $('.st-wahl select', d).value = aktiv; $('.st-jahr', d).hidden = a.ohneJahr; inhalt.setAttribute('aria-label', a.name); inhalt.scrollTop = 0;
    // Große Bestände brauchen am Handy einen Moment: erst den Hinweis zeichnen lassen, dann rechnen
    if (db.belege.length < 2000 || (fertig.has(s.jahr) && a.id !== 'jahre')) return fuelle(a);
    inhalt.setAttribute('aria-busy', 'true'); inhalt.innerHTML = leer('Wird berechnet …');
    setTimeout(() => nr === lauf && d.isConnected && fuelle(a), 30);
  };
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-st]');
    if (b) { aktiv = b.dataset.st; zeige(); }
    else if (e.target.closest('[data-mehr]')) $('.st-treffer', d).innerHTML = s.liste($('.st-suche', d)?.value, true);
    else if (e.target === d || e.target.closest('.x')) d.close(); // Klick auf d selbst = Hintergrund
  });
  d.addEventListener('change', e => {
    if (e.target.closest('.st-wahl')) { aktiv = e.target.value; zeige(); } else if (e.target.closest('.st-jahr')) { s.jahr = e.target.value; zeige(); }
  });
  inhalt.addEventListener('input', e => { if (e.target.matches('.st-suche')) $('.st-treffer', d).innerHTML = s.liste(e.target.value); });
  // Monatsverlauf einer Zeile entsteht erst beim Aufklappen; „toggle“ steigt nicht auf, deshalb die Einfangphase
  inhalt.addEventListener('toggle', e => { const z = e.target; if (z.open && z.dataset.monate !== undefined && z.children.length === 1) z.insertAdjacentHTML('beforeend', s.monate(z.dataset.monate)); }, true);
  d.addEventListener('close', () => d.remove());
  root.appendChild(d); d.showModal(); zeige(); ($$('[data-st]', d).find(b => b.dataset.st === aktiv && b.offsetParent) || $('.st-wahl select', d)).focus();
}
