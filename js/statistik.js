// Statistiken der Übersicht: Auswertung der Belege/Verträge und das Fenster dazu.
// Umsatz pro Monat = festgeschriebene Rechnungen (netto, nach Rechnungsdatum) abzüglich Gutschriften.
import { esc, eur, dDE, today, byId, r2 } from './util.js';
import { kundenName } from './beleg.js';
import { zaehlt, zeilenSumme } from './calc.js';
import { MONATE_LANG, geplant, monatswert } from './plan.js';
import { badge, $, $$ } from './ui.js';

const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const summe = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
const ganz = n => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(n);
const anzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

// ---------- Auswertung ----------
export const laufendeVertraege = db => db.auftraege.filter(a => a.art === 'vertrag' && a.statusId === 'aktiv');

/** Unbezahlte Rechnungen, älteste Fälligkeit zuerst */
export const offeneRechnungen = db => db.belege.filter(b => b.art === 'RE' && b.status === 'gebucht' && !b.bezahlt)
  .sort((a, b) => a.snapshot.zahlung.faellig.localeCompare(b.snapshot.zahlung.faellig));

/** Umsatzwirksame Belege als { b, netto }. Die Gutschrift zu einer stornierten Rechnung zählt nicht, sonst würde doppelt abgezogen. */
export function umsaetze(db) {
  return db.belege.filter(b => b.status === 'gebucht' && (b.art === 'RE' || (b.art === 'GS' && byId(db.belege, b.vorgaengerId)?.status !== 'storniert')))
    .map(b => ({ b, netto: b.art === 'GS' ? -Math.abs(b.snapshot.summen.netto) : b.snapshot.summen.netto }));
}

/**
 * Alle Umsatzbuchungen eines Jahres, je Leistungsmonat und Leistungsgruppe: { was: 'geplant'|'berechnet'|'bezahlt', monat: 1–12, objektId, kundeId, gruppeId, wert }.
 * geplant   = Verträge nach Monatsplan und beauftragte Einzelaufträge im Monat der Ausführung
 * berechnet = umsatzwirksame Belege im Leistungsmonat (ohne Leistungsdatum: Rechnungsdatum); bezahlt = davon als bezahlt markiert
 */
export function buchungen(db, jahr) {
  const liste = [], gruppe = p => byId(db.artikel, p.artikelId)?.gruppeId || p.gruppeId || '';
  const buche = (was, monat, objektId, kundeId, p, wert) => wert && liste.push({ was, monat, objektId, kundeId, gruppeId: gruppe(p), wert });
  for (const a of db.auftraege) {
    const kundeId = byId(db.objekte, a.objektId)?.kundeId || '';
    if (a.art === 'vertrag') {
      // erledigte Verträge zählen nur mit Enddatum, sonst liefen sie im Plan ewig weiter
      if (a.statusId !== 'aktiv' && !(a.statusId === 'erledigt' && a.bis)) continue;
      for (let m = 1; m <= 12; m++) geplant(a, `${jahr}-${String(m).padStart(2, '0')}`, db.config).forEach(({ p, wert }) => buche('geplant', m, a.objektId, kundeId, p, wert));
    } else if (['aktiv', 'erledigt'].includes(a.statusId)) {
      const d = a.von || a.datum || '';
      if (d.startsWith(jahr)) a.positionen.filter(zaehlt).forEach(p => buche('geplant', Number(d.slice(5, 7)), a.objektId, kundeId, p, zeilenSumme(p)));
    }
  }
  for (const { b, netto } of umsaetze(db)) {
    const d = b.leistungVon || b.datum; if (!d.startsWith(jahr)) continue;
    const vz = netto * b.snapshot.summen.netto < 0 ? -1 : 1; // Gutschriften mit positiven Beträgen ziehen ab
    b.positionen.forEach((p, i) => {
      const z = b.snapshot.summen.zeilen[i]; if (!z?.zaehlt) return;
      buche('berechnet', Number(d.slice(5, 7)), b.objektId, b.kundeId, p, vz * z.summe);
      if (b.bezahlt) buche('bezahlt', Number(d.slice(5, 7)), b.objektId, b.kundeId, p, vz * z.summe);
    });
  }
  return liste;
}

export const AUFTEILUNG = { kunde: 'Kunde', objekt: 'Objekt', gruppe: 'Leistungsgruppe', marker: 'Marker' };
/** Buchungen aufteilen: [{ id, name, zusatz, href, geplant, berechnet, bezahlt }], größter Wert zuerst. Bei Markern zählt ein Objekt unter jedem seiner Marker. */
export function aufteilen(db, liste, nach) {
  const zeilen = new Map();
  const schluessel = x => nach === 'kunde' ? [x.kundeId] : nach === 'objekt' ? [x.objektId] : nach === 'gruppe' ? [x.gruppeId] : (o => o?.marker?.length ? o.marker : [''])(byId(db.objekte, x.objektId));
  liste.forEach(x => schluessel(x).forEach(k => {
    const z = zeilen.get(k) || { id: k, geplant: 0, berechnet: 0, bezahlt: 0 };
    z[x.was] = r2(z[x.was] + x.wert); zeilen.set(k, z);
  }));
  const kopf = { kunde: id => { const k = byId(db.kunden, id); return { name: kundenName(k) || 'Ohne Kunde', href: k && '#/kunden/' + id }; },
    objekt: id => { const o = byId(db.objekte, id); return { name: o?.bezeichnung || 'Ohne Objekt', zusatz: kundenName(byId(db.kunden, o?.kundeId)), href: o && '#/objekte/' + id }; },
    gruppe: id => ({ name: byId(db.config.artikelgruppen, id)?.name || 'Ohne Gruppe' }),
    marker: id => ({ name: id || 'Ohne Marker', href: id && '#/objekte?marker=' + encodeURIComponent(id) }) }[nach];
  return [...zeilen.values()].map(z => ({ ...z, ...kopf(z.id) })).sort((a, b) => Math.max(b.geplant, b.berechnet) - Math.max(a.geplant, a.berechnet));
}

// ---------- Bausteine ----------
const zahlen = list => `<dl class="st-zahlen">${list.map(([l, v, art = '']) => `<div class="${art}"><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const leer = t => `<p class="leer">${esc(t)}</p>`;
const balken = (wert, max, art = '') => `<span class="st-bahn">${wert > 0 && max > 0 ? `<i class="${art}" style="width:${wert / max * 100}%"></i>` : ''}</span>`;
const link = (href, text, da = true) => da ? `<a href="${esc(href)}">${esc(text)}</a>` : `<span>${esc(text)}</span>`;

/** Säulen je Monat; Werte unter null (Gutschriften) gehen nach unten */
function saeulen(werte, jahr) {
  const groesste = Math.max(...werte.map(Math.abs), 1), roh = groesste / 4, zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map(f => f * zehner).find(s => s >= roh);
  const oben = Math.max(Math.ceil(Math.max(...werte) / schritt), 0) * schritt, unten = Math.min(Math.floor(Math.min(...werte) / schritt), 0) * schritt;
  const spanne = (oben - unten) || schritt, y = v => (v - unten) / spanne * 100;
  const linien = []; for (let v = unten; v <= oben + schritt / 2; v += schritt) linien.push(v);
  const top = werte.indexOf(Math.max(...werte));
  return `<div class="st-plot"><div class="st-raster" aria-hidden="true">${linien.map(v => `<div class="${Math.abs(v) < schritt / 2 ? 'null' : ''}" style="bottom:${y(v)}%"><span>${ganz(v)}</span></div>`).join('')}</div>
    <div class="st-saeulen">${werte.map((v, i) => `<div class="st-saeule" tabindex="0" role="img" aria-label="${MONATE_LANG[i]} ${jahr}: ${eur(v)}">
      ${v ? `<i class="${v < 0 ? 'minus' : ''}" style="bottom:${y(Math.min(v, 0))}%;height:${Math.abs(v) / spanne * 100}%"></i>` : ''}
      ${i === top && v > 0 ? `<b style="bottom:${y(v)}%">${ganz(v)} €</b>` : ''}
      <span class="st-tip" style="bottom:${Math.min(y(Math.max(v, 0)), 78)}%"><strong>${eur(v)}</strong>${MONATE_LANG[i]} ${jahr}</span></div>`).join('')}</div></div>
    <div class="st-achse" aria-hidden="true">${MONATE.map(m => `<span>${m}</span>`).join('')}</div>`;
}

// ---------- Ansichten ----------
function ansichtMonate(db, jahr) {
  const alle = umsaetze(db), im = j => alle.filter(u => u.b.datum.startsWith(j)), um = im(jahr), vor = im(String(jahr - 1));
  const werte = MONATE.map((_, i) => summe(um.filter(u => Number(u.b.datum.slice(5, 7)) === i + 1), u => u.netto));
  if (!um.length) return leer(`Für ${jahr} gibt es noch keine festgeschriebenen Rechnungen.`);
  const n = um.filter(u => u.b.art === 'RE').length, g = um.length - n;
  return zahlen([[`Umsatz ${jahr} (netto)`, eur(summe(um, u => u.netto))], ['Rechnungen', n + (g ? ` und ${anzahl(g, 'Gutschrift', 'Gutschriften')}` : '')],
    ...(vor.length ? [[`Umsatz ${jahr - 1} (netto)`, eur(summe(vor, u => u.netto))]] : [])]) +
    `<h3>Umsatz pro Monat in Euro</h3>${saeulen(werte, jahr)}
    <details class="st-tab"><summary>Als Tabelle anzeigen</summary><table><thead><tr><th>Monat</th><th class="r">Umsatz netto</th></tr></thead><tbody>${werte.map((v, i) => `<tr><td>${MONATE_LANG[i]}</td><td class="r">${eur(v)}</td></tr>`).join('')}</tbody></table></details>
    <p class="mut small">Gezählt werden festgeschriebene Rechnungen nach Rechnungsdatum, abzüglich Gutschriften. Stornierte Belege und Entwürfe zählen nicht mit.</p>`;
}

const WAS = [['geplant', 'Geplant'], ['berechnet', 'Berechnet'], ['bezahlt', 'Bezahlt']];
const legende = `<ul class="st-legende">${WAS.map(([k, l]) => `<li><i class="${k}"></i>${l}</li>`).join('')}</ul>`;
const werteVon = (liste, f = () => true) => Object.fromEntries(WAS.map(([k]) => [k, summe(liste.filter(x => x.was === k && f(x)), x => x.wert)]));
const PLAN_INFO = 'Geplant sind laufende Verträge nach Monatsplan und beauftragte Einzelaufträge. Berechnet sind festgeschriebene Rechnungen abzüglich Gutschriften, bezahlt die davon als bezahlt markierten. Alles netto und im Monat der Leistung, nicht der Rechnung.';

/** Je Monat ein Rahmen für den Plan, darin gefüllt das Berechnete und davon kräftig das Bezahlte */
function planSaeulen(monate, jahr) {
  const max = Math.max(...monate.flatMap(m => [m.geplant, m.berechnet, m.bezahlt]), 1), roh = max / 4, zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map(f => f * zehner).find(s => s >= roh), oben = Math.ceil(max / schritt - 1e-9) * schritt;
  const h = v => Math.max(0, v) / oben * 100, linien = Array.from({ length: Math.round(oben / schritt) + 1 }, (_, i) => i * schritt);
  return `<div class="st-plot"><div class="st-raster" aria-hidden="true">${linien.map(v => `<div class="${v ? '' : 'null'}" style="bottom:${h(v)}%"><span>${ganz(v)}</span></div>`).join('')}</div>
    <div class="st-saeulen">${monate.map((m, i) => `<div class="st-saeule" tabindex="0" role="img" aria-label="${MONATE_LANG[i]} ${jahr}: ${WAS.map(([k, l]) => `${l} ${eur(m[k])}`).join(', ')}">
      ${WAS.map(([k]) => m[k] > 0 ? `<i class="${k}" style="bottom:0;height:${h(m[k])}%"></i>` : '').join('')}
      <span class="st-tip" style="bottom:${Math.min(h(Math.max(m.geplant, m.berechnet)), 62)}%"><strong>${MONATE_LANG[i]} ${jahr}</strong>${WAS.map(([k, l]) => `<span><i class="${k}"></i>${l}<b>${eur(m[k])}</b></span>`).join('')}</span></div>`).join('')}</div></div>
    <div class="st-achse" aria-hidden="true">${MONATE.map(m => `<span>${m}</span>`).join('')}</div>`;
}

function ansichtPlan(db, jahr) {
  const liste = buchungen(db, jahr);
  if (!liste.length) return leer(`Für ${jahr} ist noch nichts geplant oder berechnet.`);
  const monate = MONATE.map((_, i) => werteVon(liste, x => x.monat === i + 1)), ges = werteVon(liste);
  return zahlen(WAS.map(([k, l]) => [`${l} ${jahr}`, eur(ges[k])])) + `<h3>Geplant, berechnet und bezahlt je Monat in Euro</h3>${legende}${planSaeulen(monate, jahr)}
    <details class="st-tab"><summary>Als Tabelle anzeigen</summary><table><thead><tr><th>Monat</th>${WAS.map(([, l]) => `<th class="r">${l}</th>`).join('')}</tr></thead><tbody>${monate.map((m, i) => `<tr><td>${MONATE_LANG[i]}</td>${WAS.map(([k]) => `<td class="r">${eur(m[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></details>
    <p class="mut small">${PLAN_INFO}</p>`;
}

function ansichtAufteilung(db, jahr, nach) {
  const zeilen = aufteilen(db, buchungen(db, jahr), nach), max = Math.max(...zeilen.flatMap(z => [z.geplant, z.berechnet, z.bezahlt]), 0);
  const wahl = `<label class="st-nach">Aufteilen nach <select data-nach>${Object.entries(AUFTEILUNG).map(([k, l]) => `<option value="${k}"${k === nach ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  if (!zeilen.length) return wahl + leer(`Für ${jahr} ist noch nichts geplant oder berechnet.`);
  return `${wahl}<ul class="st-liste st-auf">${zeilen.map(z => `<li><div class="st-name">${link(z.href || '', z.name, !!z.href)}${z.zusatz ? `<span class="mut small">${esc(z.zusatz)}</span>` : ''}</div>
      ${WAS.map(([k, l]) => `<div class="st-drei"><span>${l}</span>${balken(z[k], max, k)}<b>${eur(z[k])}</b></div>`).join('')}</li>`).join('')}</ul>
    <p class="mut small">${nach === 'marker' ? 'Ein Objekt mit mehreren Markern zählt bei jedem davon mit. ' : ''}${PLAN_INFO}</p>`;
}

function ansichtOffen(db) {
  const heute = today(), offen = offeneRechnungen(db), brutto = b => b.snapshot.summen.brutto;
  if (!offen.length) return leer('Alle Rechnungen sind bezahlt.');
  const tage = b => Math.round((Date.parse(heute) - Date.parse(b.snapshot.zahlung.faellig)) / 864e5);
  const ueber = offen.filter(b => tage(b) > 0);
  const stufen = [['Noch nicht fällig', -Infinity, 0], ['1 bis 14 Tage überfällig', 1, 14], ['15 bis 30 Tage überfällig', 15, 30], ['Über 30 Tage überfällig', 31, Infinity]]
    .map(([l, von, bis]) => { const x = offen.filter(b => tage(b) >= von && tage(b) <= bis); return { l, spaet: von > 0, wert: summe(x, brutto) }; });
  const max = Math.max(...stufen.map(s => s.wert));
  const faellig = b => { const t = tage(b); return t > 0 ? badge(`${anzahl(t, 'Tag', 'Tage')} überfällig`, 'rot') : t === 0 ? badge('heute fällig', 'gelb') : badge(`in ${anzahl(-t, 'Tag', 'Tagen')}`); };
  return zahlen([['Offen (brutto)', eur(summe(offen, brutto))], ['Davon überfällig', eur(summe(ueber, brutto)), ueber.length ? 'rot' : ''], ['Rechnungen', `${offen.length} offen, ${ueber.length} überfällig`]]) +
    `<h3>Offene Beträge nach Fälligkeit</h3><ul class="st-liste">${stufen.map(s => `<li><div class="st-zeile"><span>${s.l}</span>${balken(s.wert, max, s.spaet ? 'rot' : '')}<b>${eur(s.wert)}</b></div></li>`).join('')}</ul>
    <h3>Rechnungen</h3><div class="tw"><table class="list"><thead><tr><th>Fällig</th><th>Rechnung</th><th>Stand</th><th class="r">Betrag</th></tr></thead><tbody>${offen.map(b => `<tr><td>${dDE(b.snapshot.zahlung.faellig)}</td>
      <td><a href="#/belege/${esc(b.id)}">${esc(b.nr)}</a><div class="mut small">${esc(b.snapshot.kunde?.name || '')}</div></td><td>${faellig(b)}</td><td class="r">${eur(brutto(b))}</td></tr>`).join('')}</tbody></table></div>
    <p><a href="#/belege?art=RE">Alle Rechnungen öffnen</a></p>`;
}

function ansichtVertraege(db) {
  const v = laufendeVertraege(db).map(a => { const o = byId(db.objekte, a.objektId); return { a, o, k: byId(db.kunden, o?.kundeId), wert: monatswert(a, db.config) }; }).sort((x, y) => y.wert - x.wert);
  if (!v.length) return leer('Es gibt keine laufenden Verträge.');
  const ges = v.reduce((s, x) => s + x.wert, 0);
  return zahlen([['Pro Monat (netto)', eur(ges)], ['Hochgerechnet pro Jahr', eur(ges * 12)], ['Laufende Verträge', String(v.length)]]) +
    `<h3>Vertragsvolumen pro Monat je Vertrag</h3><ul class="st-liste">${v.map(x => `<li><div class="st-zeile">${link('#/auftraege/' + x.a.id, x.a.titel || x.a.nr)}${balken(x.wert, v[0].wert)}<b>${eur(x.wert)}</b></div>
      <p class="mut small">${esc([x.a.nr, kundenName(x.k), x.o?.bezeichnung].filter(Boolean).join(' · '))}${ges ? ` · ${Math.round(x.wert / ges * 100)} % vom Gesamtvolumen` : ''}</p></li>`).join('')}</ul>`;
}

const ANSICHTEN = [
  { id: 'plan', name: 'Plan und Umsatz', jahr: true, html: ansichtPlan },
  { id: 'aufteilung', name: 'Aufteilung', jahr: true, html: ansichtAufteilung },
  { id: 'monate', name: 'Rechnungen pro Monat', jahr: true, html: ansichtMonate },
  { id: 'offen', name: 'Offene Rechnungen', html: ansichtOffen },
  { id: 'vertraege', name: 'Verträge', html: ansichtVertraege }
];

// ---------- Fenster ----------
/** Öffnet das Statistikfenster. Es hängt in root und verschwindet damit beim Seitenwechsel. */
export function statistikFenster(root, db, start = 'plan') {
  const jetzt = today().slice(0, 4), mitUmsatz = [...new Set(umsaetze(db).map(u => u.b.datum.slice(0, 4)))].sort().reverse();
  const jahre = [...new Set([String(Number(jetzt) + 1), jetzt, ...mitUmsatz])].sort().reverse(); // nächstes Jahr für den Plan
  let aktiv = start, jahr = jetzt, nach = 'kunde';
  const d = document.createElement('dialog'); d.className = 'stat'; d.setAttribute('aria-labelledby', 'st-titel');
  d.innerHTML = `<div class="st-kopf"><h2 id="st-titel">Statistiken</h2><label class="st-jahr">Jahr <select>${jahre.map(j => `<option${j === jahr ? ' selected' : ''}>${j}</option>`).join('')}</select></label>
      <button type="button" class="x" aria-label="Schließen">✕</button></div>
    <div class="st-reiter" role="tablist" aria-label="Statistik wählen">${ANSICHTEN.map(a => `<button type="button" role="tab" id="st-r-${a.id}" data-st="${a.id}" aria-controls="st-inhalt">${a.name}</button>`).join('')}</div>
    <div class="st-inhalt" id="st-inhalt" role="tabpanel" tabindex="0"></div>`;
  const zeige = () => {
    const a = ANSICHTEN.find(x => x.id === aktiv), inhalt = $('.st-inhalt', d);
    $$('[data-st]', d).forEach(b => { const an = b.dataset.st === aktiv; b.setAttribute('aria-selected', an); b.tabIndex = an ? 0 : -1; });
    $('.st-jahr', d).hidden = !a.jahr;
    inhalt.setAttribute('aria-labelledby', 'st-r-' + aktiv); inhalt.innerHTML = a.html(db, jahr, nach); inhalt.scrollTop = 0;
  };
  const waehle = b => { aktiv = b.dataset.st; zeige(); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-st]');
    if (b) waehle(b); else if (e.target === d || e.target.closest('.x')) d.close(); // Klick auf d selbst = Hintergrund
  });
  $('.st-reiter', d).addEventListener('keydown', e => {
    const r = $$('[data-st]', d), i = r.indexOf(e.target), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: r.length - 1 }[e.key];
    if (i < 0 || n === undefined) return;
    e.preventDefault(); const z = r[(n + r.length) % r.length]; z.focus(); waehle(z);
  });
  $('.st-jahr select', d).addEventListener('change', e => { jahr = e.target.value; zeige(); });
  $('.st-inhalt', d).addEventListener('change', e => { if (e.target.matches('[data-nach]')) { nach = e.target.value; zeige(); $('[data-nach]', d).focus(); } });
  d.addEventListener('close', () => d.remove());
  root.appendChild(d); zeige(); d.showModal(); $(`#st-r-${aktiv}`, d).focus();
}
