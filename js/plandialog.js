// Fenster "Monatsplan" einer Vertragsposition: Wiederholung wählen, Monate ansehen und einzeln ändern.
import { esc, eur, num, num2, today, byId, clone } from './util.js';
import { zeilenSumme } from './calc.js';
import { db } from './store.js';
import { $, badge } from './ui.js';
import * as P from './plan.js';

const ARTEN = [['pauschal', 'Festes Intervall (Durchschnitt)'], ['woche', 'Jede oder alle x Wochen'], ['gerade', 'Gerade Kalenderwochen'], ['ungerade', 'Ungerade Kalenderwochen'],
  ['monat', 'Jeden oder alle x Monate'], ['fest', 'Feste Anzahl pro Monat']];
const NTE = [[1, '1.'], [2, '2.'], [3, '3.'], [4, '4.'], [5, '5.'], [-1, 'letzter']];

/** Öffnet den Plan der Position p im Auftrag a. fertig(plan | null) wird nur bei „Übernehmen“ gerufen. */
export function planDialog(root, p, a, fertig) {
  const cfg = db.config, plan = clone(p.plan || P.neuerPlan()), einheit = byId(cfg.einheiten, p.einheitId)?.name || '';
  const vorher = JSON.stringify(plan), start0 = a.von || a.datum || today();
  const berechnet = new Set(db.belege.filter(b => b.auftragId === a.id && b.art === 'RE' && b.status !== 'storniert' && b.leistungVon).map(b => b.leistungVon.slice(0, 7)));
  const heute = today().slice(0, 7), bisJahr = a.bis ? a.bis.slice(0, 4) : '9999';
  let jahr = Number([[heute.slice(0, 4), start0.slice(0, 4)].sort()[1], bisJahr].sort()[0]);
  let wahl = plan.stufen.indexOf(P.stufeFuer(plan, heute)), frage = null;

  const d = document.createElement('dialog'); d.className = 'stat plan'; d.setAttribute('aria-labelledby', 'pl-titel');
  d.innerHTML = `<div class="st-kopf"><div class="pl-kopf"><h2 id="pl-titel">Monatsplan</h2><p class="mut">${esc(p.bezeichnung || p.nr || 'Position')}</p></div><button type="button" class="x" aria-label="Schließen">✕</button></div>
    <div class="st-inhalt"><div id="pl-regel"></div><div id="pl-monate"></div></div>
    <div class="pl-fuss"><button type="button" class="btn ghost" data-pl="zu">Abbrechen</button><button type="button" class="btn" data-pl="ok">Übernehmen</button></div>`;

  const knoepfe = (feld, liste, aktiv) => `<div class="pl-tage" role="group">${liste.map(([v, l, lang]) => `<button type="button" data-schalter="${feld}" data-wert="${v}" aria-pressed="${aktiv?.includes(v) || false}"${lang ? ` aria-label="${lang}"` : ''}>${l}</button>`).join('')}</div>`;
  const zahl = (feld, l, v, min, max, w = 1, schritt = 1) => `<div class="fld w${w}"><label for="pl-${feld}">${l}</label><input id="pl-${feld}" type="number" inputmode="decimal" min="${min}"${max ? ` max="${max}"` : ''} step="${schritt}" data-regel="${feld}" value="${v ?? ''}"></div>`;

  function zeigeRegel() {
    const s = plan.stufen[wahl], monatlich = s.art === 'monat', tage = P.TAGE_KURZ.map((t, i) => [i + 1, t, P.TAGE[i]]);
    const name = x => x.ab ? `Ab ${P.monatName(x.ab)}` : 'Von Anfang an';
    $('#pl-regel', d).innerHTML = `${plan.stufen.length > 1 ? `<div class="pl-stufen" role="group" aria-label="Zeitraum der Regel">${plan.stufen.map((x, i) => `<button type="button" data-stufe="${i}" aria-pressed="${i === wahl}"><b>${name(x)}</b>${esc(P.beschreibe(x, p, cfg))}${x.menge != null ? `, je ${num(x.menge)} ${esc(einheit)}` : ''}</button>`).join('')}</div>` : ''}
      <div class="g4">
        <div class="fld w2"><label for="pl-art">Wiederholung</label><select id="pl-art" data-regel="art">${ARTEN.map(([v, l]) => `<option value="${v}"${v === s.art ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        ${s.art === 'pauschal' ? `<p class="mut w2 pl-text">${esc(P.beschreibe(s, p, cfg))}: rechnet jeden Monat mit ${num(P.monatsStand({ ...p, plan: null }, {}, heute, cfg).einsaetze)} Einsätzen.</p>` : ''}
        ${s.art === 'fest' ? zahl('anzahl', 'Einsätze pro Monat', s.anzahl, 0, 0, 1, 'any') : ''}
        ${s.art === 'woche' ? zahl('alle', 'Alle … Wochen', s.alle, 1, 52) : ''}${monatlich ? zahl('alle', 'Alle … Monate', s.alle, 1, 60) : ''}
        ${s.art === 'woche' || monatlich ? `<div class="fld w1"><label for="pl-start">Gezählt ab</label><input id="pl-start" type="date" data-regel="start" value="${esc(s.start || start0)}"></div>` : ''}
        ${monatlich ? `<div class="fld w2"><label for="pl-modus">Tag im Monat</label><select id="pl-modus" data-regel="modus"><option value="wochentag">An einem Wochentag, z. B. 3. Montag</option><option value="tag"${s.modus === 'tag' ? ' selected' : ''}>An einem festen Tag, z. B. am 15.</option></select></div>` : ''}
        ${monatlich && s.modus === 'tag' ? zahl('monatstag', 'Tag (1 bis 31)', s.monatstag, 1, 31) : ''}
        ${monatlich && s.modus !== 'tag' ? `<div class="fld w2"><span class="pl-l">Der wievielte im Monat</span>${knoepfe('nte', NTE, s.nte)}</div>` : ''}
        ${P.hatTermine(s) && !(monatlich && s.modus === 'tag') ? `<div class="fld w2"><span class="pl-l">Wochentage</span>${knoepfe('tage', tage, s.tage)}</div>` : ''}
      </div>
      ${P.hatTermine(s) ? `<p class="hinweis pl-satz">${P.vollstaendig(s) ? 'Einsatz ' + esc(P.beschreibe(s, p, cfg)).replace(/\.?$/, '.') : 'Wähle noch aus, an welchen Tagen der Einsatz ist.'}</p>` : ''}
      ${s.art === 'gerade' || s.art === 'ungerade' ? '<p class="mut small">Hat ein Jahr 53 Kalenderwochen, folgen am Jahreswechsel zwei ungerade Wochen aufeinander. Soll der Abstand immer genau zwei Wochen sein, nimm „alle 2 Wochen“.</p>' : ''}
      <div class="pl-neu"><label for="pl-ab">Ab einem Monat anders planen</label><input id="pl-ab" type="month" value="${P.monatPlus(heute, 1)}"><button type="button" class="btn s ghost" data-pl="neu">Neue Regel ab diesem Monat</button>
        ${wahl ? `<button type="button" class="btn s ghost danger" data-pl="weg">Regel „${name(s)}“ entfernen</button>` : ''}</div>`;
  }

  function zeigeMonate() {
    const pp = { ...p, plan }; let sumE = 0, sumM = 0, sumW = 0;
    const zeilen = P.MONATE_LANG.map((n, i) => {
      const ym = `${jahr}-${String(i + 1).padStart(2, '0')}`;
      if (!P.imVertrag(a, ym)) return `<tr class="aus"><td>${n}</td><td colspan="6">außerhalb der Laufzeit</td></tr>`;
      const st = P.monatsStand(pp, a, ym, cfg), menge = P.monatsMenge(st), wert = zeilenSumme({ ...p, menge });
      sumE += st.einsaetze; sumM += menge; sumW += wert;
      const feld = (f, l) => `<label><span>${l}</span><input type="number" inputmode="decimal" min="0" step="any" data-ym="${ym}" data-feld="${f}" aria-label="${l}, ${P.monatName(ym)}" value="${st[f]}"${st.geaendert[f] ? ' class="neu"' : ''}></label>`;
      const geaendert = st.geaendert.einsaetze || st.geaendert.menge;
      const tage = P.hatTermine(st.stufe) ? st.termine.map(t => `<span>${P.TAGE_KURZ[P.wochentag(t) - 1]} ${Number(t.slice(8))}.</span>`).join(' ') || 'kein Termin' : '';
      return `<tr${geaendert ? ' class="neu"' : ''}><td class="pl-m">${n}${berechnet.has(ym) ? ' ' + badge('berechnet', 'gruen') : ''}</td><td class="pl-t">${tage}${st.geaendert.einsaetze ? `<em>laut Regel ${num(st.regel.einsaetze)}</em>` : ''}</td>
        <td class="pl-e">${feld('einsaetze', 'Einsätze')}</td><td class="pl-e">${feld('menge', 'Menge je Einsatz')}</td><td class="r pl-g">${num2(menge)} ${esc(einheit)}</td><td class="r pl-w">${eur(wert)}</td>
        <td class="pl-r">${geaendert ? `<button type="button" class="x" data-zurueck="${ym}" title="Änderung zurücknehmen" aria-label="Änderung im ${P.monatName(ym)} zurücknehmen">↺</button>` : ''}</td></tr>
        ${frage?.ym === ym ? `<tr class="pl-frage"><td colspan="7"><p>${frage.feld === 'menge' ? 'Menge je Einsatz' : 'Einsätze'} ${num(frage.wert)}: Wie lange soll das gelten?</p><div class="acts left"><button type="button" class="btn s" data-pl="nur">Nur ${P.monatName(ym)}</button><button type="button" class="btn s ghost" data-pl="ab">Ab ${P.monatName(ym)} immer</button></div></td></tr>` : ''}`;
    }).join('');
    $('#pl-monate', d).innerHTML = `<div class="pl-jahr"><h3>Monate</h3><button type="button" class="btn s ghost" data-pl="zurueck" aria-label="Vorheriges Jahr">‹</button><b>${jahr}</b><button type="button" class="btn s ghost" data-pl="vor" aria-label="Nächstes Jahr">›</button></div>
      <div class="tw"><table class="pl-tab"><thead><tr><th>Monat</th><th>Termine</th><th>Einsätze</th><th>Menge je Einsatz</th><th class="r">Monatsmenge</th><th class="r">Netto</th><th></th></tr></thead><tbody>${zeilen}</tbody>
      <tfoot><tr><td class="pl-m">Summe ${jahr}</td><td class="pl-t"></td><td class="pl-e">${num(sumE)}<span class="pl-nur"> Einsätze</span></td><td></td><td class="r pl-g">${num2(sumM)} ${esc(einheit)}</td><td class="r pl-w">${eur(sumW)}</td><td></td></tr></tfoot></table></div>
      ${berechnet.size ? '<p class="mut small">Für Monate mit „berechnet“ gibt es schon eine Rechnung. Sie ändert sich durch den Plan nicht mehr.</p>' : ''}`;
  }
  const zeige = () => { zeigeRegel(); zeigeMonate(); };
  const zu = () => { if (JSON.stringify(plan) === vorher || confirm('Änderungen am Plan verwerfen?')) d.close(); };

  d.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    e.stopPropagation();
    const s = plan.stufen[wahl], { schalter, wert, stufe, zurueck, pl } = b.dataset;
    if (schalter) {
      const v = Number(wert), l = s[schalter] || []; s[schalter] = l.includes(v) ? l.filter(x => x !== v) : [...l, v].sort((x, y) => x - y);
      zeige(); $(`[data-schalter="${schalter}"][data-wert="${wert}"]`, d).focus();
    } else if (stufe) { wahl = Number(stufe); zeige(); $(`[data-stufe="${wahl}"]`, d).focus(); }
    else if (zurueck) { P.setzeMonat(plan, zurueck, 'einsaetze', null); P.setzeMonat(plan, zurueck, 'menge', null); frage = null; zeigeMonate(); $(`[data-ym="${zurueck}"]`, d)?.focus(); }
    else if (pl === 'zurueck' || pl === 'vor') { jahr += pl === 'vor' ? 1 : -1; frage = null; wahl = plan.stufen.indexOf(P.stufeFuer(plan, String(jahr) === heute.slice(0, 4) ? heute : jahr + '-01')); zeige(); $(`[data-pl="${pl}"]`, d).focus(); }
    else if (pl === 'nur' || pl === 'ab') {
      const { ym, feld, wert: w } = frage; frage = null;
      if (pl === 'ab') { P.setzeAb(plan, ym, feld, w); wahl = plan.stufen.findIndex(x => x.ab === ym); }
      zeige(); $(`[data-ym="${ym}"][data-feld="${feld}"]`, d)?.focus();
    } else if (pl === 'neu') {
      const ab = $('#pl-ab', d).value; if (!/^\d{4}-\d\d$/.test(ab)) return meldung('Bitte erst einen Monat wählen.');
      if (!P.imVertrag(a, ab)) return meldung('Der Monat liegt außerhalb der Laufzeit.');
      wahl = P.neueStufe(plan, ab); jahr = Number(ab.slice(0, 4)); zeige(); $('#pl-art', d).focus();
    } else if (pl === 'weg') { plan.stufen.splice(wahl, 1); wahl--; zeige(); $('#pl-art', d).focus(); }
    else if (pl === 'ok') {
      const i = plan.stufen.findIndex(x => !P.vollstaendig(x));
      if (i >= 0) { wahl = i; zeige(); return meldung('Bitte die Wiederholung noch vervollständigen.'); }
      d.close(); fertig(P.planOderNichts(plan));
    } else zu();
  });
  // Meldungen im Fenster selbst, die normalen liegen unter dem Dialog
  const meldung = t => { $('.pl-fuss .msg', d)?.remove(); $('.pl-fuss', d).insertAdjacentHTML('afterbegin', `<p class="msg err" role="alert">${esc(t)}</p>`); setTimeout(() => $('.pl-fuss .msg', d)?.remove(), 4000); };

  d.addEventListener('change', e => {
    e.stopPropagation();
    const t = e.target, s = plan.stufen[wahl], { regel, ym, feld } = t.dataset;
    if (regel === 'art') {
      const alt = P.monatsStand({ ...p, plan }, a, s.ab || heute, cfg).einsaetze;
      const vorgabe = { woche: { alle: 1, start: s.start || start0, tage: s.tage || [] }, gerade: { tage: s.tage || [] }, ungerade: { tage: s.tage || [] }, fest: { anzahl: Math.round(alt) || 1 },
        monat: { alle: 1, start: s.start || start0, modus: 'wochentag', nte: s.nte || [1], tage: s.tage || [], monatstag: s.monatstag || 1 }, pauschal: {} }[t.value];
      plan.stufen[wahl] = { ab: s.ab, art: t.value, menge: s.menge ?? null, ...vorgabe };
    } else if (regel) {
      if (t.type !== 'number') s[regel] = t.value;
      else { const v = Number(t.value), min = Number(t.min), max = Number(t.max) || Infinity; s[regel] = regel === 'anzahl' ? Math.max(0, v) : Math.min(max, Math.max(min, Math.floor(v) || min)); }
    } else if (ym) {
      const st = P.monatsStand({ ...p, plan }, a, ym, cfg), w = t.value === '' ? null : Math.max(0, Number(t.value));
      const zurueck = w === null || w === st.regel[feld];
      P.setzeMonat(plan, ym, feld, zurueck ? null : w); frage = zurueck ? null : { ym, feld, wert: w };
      zeigeMonate(); ($('[data-pl="nur"]', d) || $(`[data-ym="${ym}"][data-feld="${feld}"]`, d)).focus(); return;
    } else return;
    zeige(); $(`[data-regel="${regel}"]`, d)?.focus();
  });
  d.addEventListener('input', e => e.stopPropagation());
  d.addEventListener('cancel', e => { e.preventDefault(); zu(); });
  d.addEventListener('close', () => d.remove());
  root.appendChild(d); zeige(); d.showModal(); $('#pl-art', d).focus();
}
