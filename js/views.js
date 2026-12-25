// Alle Seiten der Anwendung. Jede Seite: (el, params) => void, rendert in el.
import { esc, eur, num2, dDE, today, uid, clone, byId, nameOf, getP } from './util.js';
import { db, put, del, save, schreibeFest, exportAlles, exportSammlung, importAlles, zuruecksetzen, lokal, simulation, waehleBestand, SAMMLUNGEN } from './store.js';
import { simulationsInfo, loescheSimulation } from './simspeicher.js';
import { $, $$, formular, binde, tabelle, sucheInTabellen, toast, download, badge, feld, optionen } from './ui.js';
import { KUNDE, ANSPRECHPARTNER, OBJEKT, ARTIKEL, AUFTRAG, BELEG_KOPF, FIRMA, CFG_LISTEN, CFG_GRUPPEN } from './schema.js';
import { positionsEditor } from './positionen.js';
import { kontext, kundenName, ausAuftrag, leererBeleg, kopiereBeleg, nummerFuer } from './beleg.js';
import { berechne } from './calc.js';
import { erzeugeXML, PROFILE } from './zugferd.js';
import { formatNummer, naechsteNummer, pruefeSchema } from './nummern.js';
import { monatswert } from './plan.js';
import { laufendeVertraege, offeneRechnungen, statistikFenster } from './statistik.js';

export const state = { dirty: false };
const go = h => { if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h; };
const kopf = (titel, sub = '', aktionen = '') => `<div class="ph"><div><h1>${titel}</h1>${sub ? `<p class="mut">${sub}</p>` : ''}</div><div class="acts">${aktionen}</div></div>`;
const naechsteNr = (list, start, pre = '') => {
  const max = list.reduce((m, x) => Math.max(m, Number(String(x.nr).replace(/\D/g, '')) || 0), start);
  return pre ? pre + String(max + 1).padStart(4, '0') : String(max + 1);
};
const suche = (ph = 'Suchen …') => `<input type="search" class="q" placeholder="${ph}" autocomplete="off">`;
function filterbar(el) {
  const q = $('.q', el); if (!q) return;
  q.addEventListener('input', () => sucheInTabellen(el, q.value));
}
function klickbar(el) {
  el.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a,button,input,select')) go(tr.dataset.href); });
  el.addEventListener('keydown', e => { const tr = e.target.closest('tr[data-href]'); if (tr && e.key === 'Enter') go(tr.dataset.href); });
}
const belegStatus = b => b.status === 'entwurf' ? badge('Entwurf', 'gelb') : b.status === 'storniert' ? badge('storniert', 'rot') : badge('gebucht', 'gruen');
const belegSumme = b => (b.snapshot ? b.snapshot.summen : kontext(b, db).summen).brutto;
const belegKunde = b => b.snapshot?.kunde?.name || kundenName(byId(db.kunden, b.kundeId));
const neuesteZuerst = (l, f = b => b.datum + (b.nr || 'zzz')) => l.map(b => [f(b), b]).sort((x, y) => x[0] < y[0] ? 1 : x[0] > y[0] ? -1 : 0).map(x => x[1]);
const artName = id => nameOf(db.config.belegarten, id, id);

// ---------- Detailrahmen: Registerkarten + Nebenliste ----------
const NEBEN = {
  kunden: { titel: 'Kunden', list: () => db.kunden, label: k => kundenName(k), nr: k => k.nr },
  objekte: { titel: 'Objekte', list: () => db.objekte, label: o => o.bezeichnung, nr: o => o.nr },
  artikel: { titel: 'Artikel', list: () => db.artikel, label: a => a.bezeichnung, nr: a => a.nr },
  auftraege: { titel: 'Aufträge', list: () => db.auftraege, label: a => a.titel || a.nr, nr: a => a.nr }
};
const kurz = (t, n = 15) => { t = String(t || ''); return t.length > n ? t.slice(0, n).trimEnd() + '…' : t; };

/** Legt um den Seiteninhalt ein Raster: links Inhalt mit Registerkarten, rechts (PC) die Liste der anderen Datensätze. */
function detailRahmen(el, typ, id) {
  const main = document.createElement('div'); main.className = 'dmain';
  main.append(...[...el.children].filter(c => !c.classList.contains('savebar')));
  const d = NEBEN[typ], list = d.list();
  const aside = document.createElement('aside'); aside.className = 'neben'; aside.setAttribute('aria-label', 'Weitere ' + d.titel);
  aside.innerHTML = `<div class="nh"><b>${esc(d.titel)}</b><a href="#/${typ}/neu" title="Neu anlegen">+</a></div>
    <input type="search" class="nq" placeholder="Filtern" aria-label="${esc(d.titel)} filtern">
    <div class="nl">${list.map(x => `<a href="#/${typ}/${x.id}" title="${esc(d.nr(x) + ' · ' + d.label(x))}"${x.id === id ? ' aria-current="page"' : ''}><small>${esc(d.nr(x))}</small>${esc(kurz(d.label(x)))}</a>`).join('')}</div>`;
  const wrap = document.createElement('div'); wrap.className = 'detail';
  wrap.append(main, aside); el.prepend(wrap);
  aside.querySelector('.nq').addEventListener('input', e => { const q = e.target.value.toLowerCase(); aside.querySelectorAll('.nl a').forEach(a => a.hidden = q && !a.title.toLowerCase().includes(q)); });
  requestAnimationFrame(() => aside.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }));
  register(main);
  return main;
}

/** Macht aus Fieldsets und H2-Abschnitten Registerkarten. Alles bleibt untereinander sichtbar; ein Klick springt hinunter. */
function register(root) {
  const secs = []; let cur = null;
  for (const k of [...root.children]) {
    if (k.matches('.ph,.hinweis,.savebar,nav.register,#pvw')) { cur = null; continue; }
    if (k.tagName === 'FORM') { k.querySelectorAll(':scope > fieldset.sec').forEach(f => secs.push([f, f.querySelector('legend')?.textContent])); cur = null; continue; }
    if (k.tagName === 'H2') { cur = document.createElement('section'); cur.className = 'blk'; k.before(cur); cur.appendChild(k); secs.push([cur, k.textContent]); continue; }
    if (k.dataset.tab) { secs.push([k, k.dataset.tab]); cur = null; continue; }
    if (cur) cur.appendChild(k);
  }
  if (secs.length < 2) return;
  const nav = document.createElement('nav'); nav.className = 'register'; nav.setAttribute('aria-label', 'Abschnitte');
  nav.innerHTML = secs.map(([, t], i) => `<button type="button" data-reg="${i}">${esc(String(t).replace(/\s*\(.*\)\s*$/, ''))}</button>`).join('');
  const first = secs[0][0], anker = first.closest('form') && first.closest('form').parentElement === root ? first.closest('form') : first;
  anker.before(nav);
  const setze = i => nav.querySelectorAll('button').forEach((b, j) => b.toggleAttribute('aria-current', i === j));
  let klick = 0;
  nav.addEventListener('click', e => {
    const b = e.target.closest('[data-reg]'); if (!b) return;
    const i = Number(b.dataset.reg); setze(i); klick = Date.now();
    secs[i][0].scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    nav.scrollTo({ left: b.offsetLeft - nav.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2 }); // nur quer, sonst bricht der Sprung zum Abschnitt ab
  });
  const spy = () => {
    if (Date.now() - klick < 900 || !nav.isConnected) return;
    const off = nav.getBoundingClientRect().bottom + 24;
    let a = 0; secs.forEach(([s], i) => { if (s.getBoundingClientRect().top <= off) a = i; });
    const seite = nav.closest('.page'), sc = seite && getComputedStyle(seite).overflowY === 'auto' ? seite : document.documentElement;
    if (sc.scrollTop > 0 && sc.clientHeight + sc.scrollTop >= sc.scrollHeight - 4) a = secs.length - 1;
    setze(a);
  };
  if (window.__regSpy) removeEventListener('scroll', window.__regSpy, true);
  window.__regSpy = spy; addEventListener('scroll', spy, { passive: true, capture: true }); setze(0);
}

/** Speichern-Leiste mit Dirty-Anzeige */
function speicherLeiste(el, onSave, extra = '') {
  el.insertAdjacentHTML('beforeend', `<div class="savebar"><span class="mut" id="dirty"></span>${extra}<button class="btn" id="save">Speichern</button></div>`);
  const mark = () => { state.dirty = true; $('#dirty').textContent = '● ungespeicherte Änderungen'; };
  $('#save').onclick = async () => { try { await onSave(); } catch (e) { return; } state.dirty = false; const d = $('#dirty'); if (d) d.textContent = ''; toast('Gespeichert'); };
  return mark;
}

// =============================== Übersicht ===============================
export function dashboard(el) {
  const offen = offeneRechnungen(db);
  const ueber = offen.filter(b => b.snapshot.zahlung.faellig < today());
  const summeOffen = offen.reduce((s, b) => s + b.snapshot.summen.brutto, 0);
  const vertr = laufendeVertraege(db), werte = new Map(vertr.map(a => [a, monatswert(a, db.config)])), mv = a => werte.get(a);
  const vol = vertr.reduce((s, a) => s + mv(a), 0);
  // Große Betriebe: hier nur die wichtigsten Zeilen, alle stehen im Statistikfenster
  const KURZ = 10, zahl = n => n.toLocaleString('de-DE');
  const alle = (l, was, text) => l.length > KURZ ? `<p><button type="button" class="btn s ghost" data-stat="${was}" aria-haspopup="dialog">Alle ${zahl(l.length)} ${text} ansehen</button></p>` : '';
  const vertrKurz = vertr.length > KURZ ? [...vertr].sort((a, b) => mv(b) - mv(a)).slice(0, KURZ) : vertr;
  // Je Objekt zählt nur der jüngste Kontakt: Wer sich seitdem gemeldet hat, ist erledigt
  const wieder = db.objekte.map(o => ({ o, k: letzterKontakt(o) })).filter(x => x.k?.wieder).sort((a, b) => a.k.wieder.localeCompare(b.k.wieder)).slice(0, 8);
  const entw = db.belege.filter(b => b.status === 'entwurf');
  const h = new Date().getHours(), gruss = h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
  const kachel = (z, l, icon) => `<b>${z}</b><span><svg><use href="#i-${icon}"/></svg>${l}</span>`;
  const kach = (z, l, href, icon) => `<a class="tile" href="${href}">${kachel(z, l, icon)}</a>`;
  el.innerHTML = `<div class="hello"><section class="hero"><svg class="welle" viewBox="0 0 340 220"><path d="M0 120c40-30 80-30 120 0s80 30 120 0 80-30 120 0M0 160c40-30 80-30 120 0s80 30 120 0 80-30 120 0M0 80c40-30 80-30 120 0s80 30 120 0 80-30 120 0"/></svg>
      <div><h1>${gruss}.</h1><p>${esc(db.config.firma.name)} · ${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <button type="button" class="gross" data-stat="plan" aria-haspopup="dialog">${eur(vol)}<small>Vertragsvolumen pro Monat${vertr.some(a => a.positionen.some(p => p.plan)) ? ' im Schnitt' : ''} (netto) aus ${zahl(vertr.length)} laufenden Verträgen</small><span class="mehr">Statistiken ansehen</span></button></section>
    <div class="tiles"><button type="button" class="tile" data-stat="offen" aria-haspopup="dialog">${kachel(eur(summeOffen), `${offen.length} offene Rechnungen${ueber.length ? `, ${ueber.length} überfällig` : ''}`, 'belege')}</button>
      ${kach(entw.length, 'Entwürfe warten aufs Festschreiben', '#/belege', 'auftraege')}
      ${kach(db.kunden.filter(k => k.status === 'aktiv').length, `aktive Kunden mit ${db.objekte.length} Objekten`, '#/kunden', 'kunden')}
      ${kach(db.artikel.length, 'Artikel und Leistungen', '#/artikel', 'artikel')}</div></div>
    <div class="duo"><div><h2>Letzte Belege</h2>` +
    tabelle([{ l: 'Datum', v: b => dDE(b.datum) }, { l: 'Beleg', v: b => `${esc(artName(b.art))} ${esc(b.nr || '')} ${b.status === 'gebucht' ? '' : belegStatus(b)}<div class="mut small">${esc(belegKunde(b))}</div>`, html: true },
      { l: 'Betrag', v: b => eur(belegSumme(b)), r: true }],
      neuesteZuerst(db.belege, b => b.datum + b.erstellt).slice(0, 8), b => '#/belege/' + b.id) +
    `</div><div><h2>${vertrKurz === vertr ? 'Laufende' : 'Größte laufende'} Verträge</h2>` + tabelle([{ l: 'Nr.', v: a => a.nr }, { l: 'Vertrag', v: a => a.titel }, { l: 'pro Monat', v: a => eur(mv(a)), r: true }], vertrKurz, a => '#/auftraege/' + a.id) + alle(vertr, 'vertraege', 'Verträge') +
    (offen.length ? `<h2>Offene Posten</h2>` + tabelle([{ l: 'Fällig', v: b => dDE(b.snapshot.zahlung.faellig) }, { l: 'Kunde', v: belegKunde }, { l: 'Betrag', v: b => eur(b.snapshot.summen.brutto), r: true }],
      offen.slice(0, KURZ), b => '#/belege/' + b.id) + alle(offen, 'offen', 'offenen Rechnungen') : '') +
    (wieder.length ? `<h2>Wieder melden</h2>` + tabelle([{ l: 'Am', v: x => x.k.wieder <= today() ? badge(dDE(x.k.wieder), 'gelb') : dDE(x.k.wieder), html: true }, { l: 'Objekt', v: x => `${esc(x.o.bezeichnung)}<div class="mut small">${esc(x.k.notiz)}</div>`, html: true }],
      wieder, x => '#/objekte/' + x.o.id) : '') + `</div></div>`;
  klickbar(el);
  $$('[data-stat]', el).forEach(b => b.onclick = () => statistikFenster(el, db, b.dataset.stat));
}

// =============================== Kunden ===============================
/** Auswahlfeld über einer Liste; f = aktuelle Werte aus der Adresse */
const filterWahl = (f, k, l, opts) => `<label>${l} <select data-f="${k}">${opts.map(([w, t]) => `<option value="${esc(w)}"${w === f[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
/** Adresse einer Liste mit ihren gesetzten Filtern */
const filterAdresse = (pfad, f) => { const p = new URLSearchParams(Object.entries(f).filter(([, w]) => w)).toString(); return pfad + (p ? '?' + p : ''); };
/** Liste in Abschnitte teilen. [, werte, ohne]: werte(x) nennt die Überschriften, unter denen x steht, ohne die für alles Übrige */
function gruppiert(liste, [, werte, ohne], tab) {
  const gruppen = new Map();
  liste.forEach(x => { const w = werte(x).filter(Boolean); (w.length ? w : ['']).forEach(n => { if (!gruppen.has(n)) gruppen.set(n, []); gruppen.get(n).push(x); }); });
  return [...gruppen].sort(([a], [b]) => !a - !b || a.localeCompare(b, 'de')).map(([n, l]) => `<section class="grp"><h2>${esc(n || ohne)} <small class="mut">${l.length}</small></h2>${tab(l)}</section>`).join('');
}
function filterAktiv(el, adresse) {
  $$('[data-f]', el).forEach(s => s.onchange = () => go(adresse({ [s.dataset.f]: s.value })));
  filterbar(el); klickbar(el);
  $('.q', el).addEventListener('input', () => $$('.grp', el).forEach(g => g.hidden = !$('tbody tr', g)));
}
const eintraege = (n, von) => n === von ? `${n} Einträge` : `${n} von ${von} Einträgen`;
const listenWahl = l => [['', 'Alle'], ...l.map(x => [x.id, x.name])];

const KUNDEN_GRUPPIERUNG = { gruppe: ['Kundengruppe', k => [nameOf(db.config.kundengruppen, k.gruppeId)], 'Ohne Kundengruppe'], ort: ['Ort', k => [k.ort], 'Ohne Ort'] };
/** Kundenliste. Filter und Gruppierung stehen wie bei den Objekten in der Adresse. */
export function kundenListe(el, _, q) {
  const f = { gruppe: q.get('gruppe') || '', nach: KUNDEN_GRUPPIERUNG[q.get('nach')] ? q.get('nach') : '' }, adresse = x => filterAdresse('#/kunden', { ...f, ...x });
  const liste = db.kunden.filter(k => !f.gruppe || k.gruppeId === f.gruppe);
  const tab = l => tabelle([{ l: 'Nr.', v: k => k.nr }, { l: 'Name', v: k => kundenName(k) }, { l: 'Ort', v: k => `${k.plz} ${k.ort}` }, { l: 'Gruppe', v: k => nameOf(db.config.kundengruppen, k.gruppeId) },
    { l: 'Ansprechp.', v: k => (k.ansprechpartner || []).length, r: true }, { l: 'Objekte', v: k => db.objekte.filter(o => o.kundeId === k.id).length, r: true },
    { l: 'Status', v: k => k.status === 'gesperrt' ? badge('gesperrt', 'rot') : badge('aktiv', 'gruen'), html: true }], l, k => '#/kunden/' + k.id);
  el.innerHTML = kopf('Kunden', eintraege(liste.length, db.kunden.length), `${suche()}<a class="btn" href="#/kunden/neu">+ Kunde</a>`) +
    `<div class="filter">${filterWahl(f, 'gruppe', 'Kundengruppe', listenWahl(db.config.kundengruppen))}
      ${filterWahl(f, 'nach', 'Gruppieren nach', [['', 'Nicht gruppieren'], ...Object.entries(KUNDEN_GRUPPIERUNG).map(([k, [n]]) => [k, n])])}
      ${f.gruppe ? `<a href="${esc(adresse({ gruppe: '' }))}">Filter aufheben</a>` : ''}</div>` + (f.nach && liste.length ? gruppiert(liste, KUNDEN_GRUPPIERUNG[f.nach], tab) : tab(liste));
  filterAktiv(el, adresse);
}

export function kundeDetail(el, [id]) {
  const neu = id === 'neu';
  const k = neu ? { id: uid('k'), nr: naechsteNr(db.kunden, 10000), typ: 'firma', anredeId: 'firma', status: 'aktiv', land: 'DE', gruppeId: 'gewerbe', preislisteId: 'standard', rabatt: 0,
    finanzen: { zahlungsbedingungId: '14netto' }, ansprechpartner: [] } : clone(byId(db.kunden, id));
  if (!k) { el.innerHTML = '<p>Kunde nicht gefunden.</p>'; return; }
  const objekte = db.objekte.filter(o => o.kundeId === k.id);
  const render = () => {
    el.innerHTML = kopf(neu ? 'Neuer Kunde' : esc(kundenName(k)), neu ? '' : `Kunde ${esc(k.nr)}`, neu ? '' : `<a class="btn ghost" href="#/objekte/neu?kunde=${k.id}">+ Objekt</a><button class="btn ghost danger" id="del">Löschen</button>`) +
      `<form class="frm" onsubmit="return false">${formular(KUNDE, k)}
       <fieldset class="sec"><legend>Ansprechpartner (${k.ansprechpartner.length})</legend><div id="aps"></div><button type="button" class="btn s ghost" id="apadd">+ Ansprechpartner</button></fieldset></form>
       ${neu ? '' : `<h2>Objekte</h2>${tabelle([{ l: 'Nr.', v: o => o.nr }, { l: 'Bezeichnung', v: o => o.bezeichnung }, { l: 'Art', v: o => nameOf(db.config.objektarten, o.objektartId) }, { l: 'Ort', v: o => o.objektadresse.ort }], objekte, o => '#/objekte/' + o.id)}
       <h2>Belege</h2>${tabelle([{ l: 'Datum', v: b => dDE(b.datum) }, { l: 'Art', v: b => artName(b.art) }, { l: 'Nummer', v: b => b.nr || '—' }, { l: 'Status', v: belegStatus, html: true }, { l: 'Betrag', v: b => eur(belegSumme(b)), r: true }],
         neuesteZuerst(db.belege.filter(b => b.kundeId === k.id)), b => '#/belege/' + b.id)}`}`;
    detailRahmen(el, 'kunden', k.id);
    aps();
    binde($('form', el), k, () => mark());
    $('#apadd').onclick = () => { k.ansprechpartner.push({ id: uid('ap'), anredeId: 'herr', vorname: '', nachname: '', haupt: !k.ansprechpartner.length, objektIds: [] }); aps(); mark(); };
    if (!neu) $('#del').onclick = async () => {
      if (objekte.length || db.belege.some(b => b.kundeId === k.id)) return toast('Kunde hat Objekte oder Belege – erst diese entfernen oder Status „gesperrt“ setzen.', 'err');
      if (confirm('Kunde wirklich löschen?')) { await del('kunden', k.id); state.dirty = false; go('#/kunden'); }
    };
    klickbar(el);
  };
  const aps = () => {
    $('#aps', el).innerHTML = k.ansprechpartner.map((a, i) => `<div class="card ap" data-ap="${i}"><div class="g4">${ANSPRECHPARTNER.map(f => feld(f, a[f.k], `ansprechpartner.${i}.${f.k}`)).join('')}
      <div class="fld w4"><label>Zuständig für Objekte</label><div class="chips">${objekte.map(o => `<label class="chk"><input type="checkbox" data-frei="1" data-obj="${o.id}" data-api="${i}"${(a.objektIds || []).includes(o.id) ? ' checked' : ''}> ${esc(o.bezeichnung)}</label>`).join('') || '<span class="mut">Kunde hat noch keine Objekte.</span>'}</div></div></div>
      <button type="button" class="btn s ghost danger" data-apdel="${i}">Entfernen</button></div>`).join('') || '<p class="mut">Noch keine Ansprechpartner.</p>';
  };
  el.addEventListener('change', e => {
    const c = e.target.closest('[data-obj]');
    if (c) { const a = k.ansprechpartner[c.dataset.api]; a.objektIds = c.checked ? [...new Set([...(a.objektIds || []), c.dataset.obj])] : (a.objektIds || []).filter(x => x !== c.dataset.obj); mark(); }
    const h = e.target.closest('[data-k$=".haupt"]');
    if (h && h.checked) { const i = Number(h.dataset.k.split('.')[1]); k.ansprechpartner.forEach((a, j) => a.haupt = j === i); aps(); }
  });
  el.addEventListener('click', e => { const d = e.target.closest('[data-apdel]'); if (d) { k.ansprechpartner.splice(Number(d.dataset.apdel), 1); aps(); mark(); } });
  render();
  const mark = speicherLeiste(el, async () => {
    if (db.kunden.some(x => x.nr === k.nr && x.id !== k.id)) { toast('Kundennummer schon vergeben', 'err'); throw new Error('dup'); }
    await put('kunden', clone(k)); if (neu) go('#/kunden/' + k.id);
  });
}

// =============================== Objekte ===============================
const leistungsgruppen = () => db.config.artikelgruppen.filter(g => g.artId === 'leistung');
const gruppenNamen = o => (o.leistungsgruppen || []).map(id => nameOf(db.config.artikelgruppen, id, id));
const alleMarker = () => [...new Set(db.objekte.flatMap(o => o.marker || []))].sort((a, b) => a.localeCompare(b, 'de'));
const letzterKontakt = o => [...(o.kontakte || [])].sort((a, b) => (b.datum || '').localeCompare(a.datum || ''))[0];
const GRUPPIERUNG = {
  gruppe: ['Objektgruppe', o => [nameOf(db.config.objektgruppen, o.gruppeId)], 'Ohne Objektgruppe'],
  leistung: ['Leistungsgruppe', gruppenNamen, 'Ohne Leistungsgruppe'], marker: ['Marker', o => o.marker || [], 'Ohne Marker'],
  kunde: ['Kunde', o => [kundenName(byId(db.kunden, o.kundeId))], 'Ohne Kunde'], art: ['Objektart', o => [nameOf(db.config.objektarten, o.objektartId)], 'Ohne Objektart'],
  filiale: ['Filiale', o => [nameOf(db.config.filialen, o.filialeId)], 'Ohne Filiale']
};

/** Objektliste. Filter und Gruppierung stehen in der Adresse und lassen sich so als Lesezeichen merken. */
export function objekteListe(el, _, q) {
  const f = { objektgruppe: q.get('objektgruppe') || '', gruppe: q.get('gruppe') || '', marker: q.get('marker') || '', nach: GRUPPIERUNG[q.get('nach')] ? q.get('nach') : '' };
  const adresse = x => filterAdresse('#/objekte', { ...f, ...x });
  const liste = db.objekte.filter(o => (!f.objektgruppe || o.gruppeId === f.objektgruppe) && (!f.gruppe || o.leistungsgruppen?.includes(f.gruppe)) && (!f.marker || o.marker?.includes(f.marker)));
  const spalten = [{ l: 'Nr.', v: o => o.nr },
    { l: 'Bezeichnung', v: o => `${esc(o.bezeichnung)}${o.marker?.length ? `<div class="mks">${o.marker.map(m => `<a class="mk" href="${esc(adresse({ marker: m }))}">${esc(m)}</a>`).join('')}</div>` : ''}`, html: true },
    { l: 'Kunde', v: o => kundenName(byId(db.kunden, o.kundeId)) }, { l: 'Objektgruppe', v: o => nameOf(db.config.objektgruppen, o.gruppeId) }, { l: 'Leistungsgruppen', v: o => gruppenNamen(o).join(', ') },
    { l: 'Ort', v: o => o.objektadresse.ort },
    { l: 'Letzter Kontakt', v: o => { const k = letzterKontakt(o); return k ? `${dDE(k.datum)} ${nameOf(db.config.kontaktarten, k.art)}` : ''; } },
    { l: 'Aufträge', v: o => db.auftraege.filter(a => a.objektId === o.id).length, r: true }];
  const tab = l => tabelle(spalten, l, o => '#/objekte/' + o.id);
  el.innerHTML = kopf('Objekte', eintraege(liste.length, db.objekte.length), `${suche()}<a class="btn" href="#/objekte/neu">+ Objekt</a>`) +
    `<div class="filter">${filterWahl(f, 'objektgruppe', 'Objektgruppe', listenWahl(db.config.objektgruppen))}
      ${filterWahl(f, 'gruppe', 'Leistungsgruppe', listenWahl(leistungsgruppen()))}
      ${filterWahl(f, 'marker', 'Marker', [['', 'Alle'], ...[...new Set([...alleMarker(), ...(f.marker ? [f.marker] : [])])].map(m => [m, m])])}
      ${filterWahl(f, 'nach', 'Gruppieren nach', [['', 'Nicht gruppieren'], ...Object.entries(GRUPPIERUNG).map(([k, [n]]) => [k, n])])}
      ${f.objektgruppe || f.gruppe || f.marker ? `<a href="${esc(adresse({ objektgruppe: '', gruppe: '', marker: '' }))}">Filter aufheben</a>` : ''}</div>` + (f.nach && liste.length ? gruppiert(liste, GRUPPIERUNG[f.nach], tab) : tab(liste));
  filterAktiv(el, adresse);
}

export function objektDetail(el, [id], q) {
  const neu = id === 'neu';
  const leerAdr = () => ({ abweichend: false, name: '', zusatz: '', strasse: '', plz: '', ort: '', land: 'DE' });
  let o;
  if (neu) {
    const kd = byId(db.kunden, q.get('kunde')) || db.kunden[0];
    o = { id: uid('o'), nr: naechsteNr(db.objekte, 0, 'OB-'), kundeId: kd?.id, bezeichnung: '', gruppeId: '', objektartId: 'buero', filialeId: db.config.firma.standardFilialeId, status: 'aktiv', steuerfallId: 'normal', zahlungsbedingungId: '',
      objektadresse: { ...leerAdr(), name: kd ? kundenName(kd) : '', strasse: kd?.strasse || '', plz: kd?.plz || '', ort: kd?.ort || '' }, rechnungsadresse: leerAdr(), lieferadresse: leerAdr() };
  } else o = clone(byId(db.objekte, id) || null);
  if (!o) { el.innerHTML = '<p>Objekt nicht gefunden.</p>'; return; }
  o.leistungsgruppen ??= []; o.marker ??= []; o.kontakte ??= [];
  o.kontakte.sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const kd = byId(db.kunden, o.kundeId);
  const aps = (kd?.ansprechpartner || []).filter(a => (a.objektIds || []).includes(o.id));
  // Gruppen, die in den Aufträgen vorkommen, aber am Objekt noch fehlen
  const ausAuftraegen = () => { const da = new Set(db.auftraege.filter(a => a.objektId === o.id).flatMap(a => a.positionen.map(p => byId(db.artikel, p.artikelId)?.gruppeId))); return leistungsgruppen().filter(g => da.has(g.id) && !o.leistungsgruppen.includes(g.id)); };
  el.innerHTML = kopf(neu ? 'Neues Objekt' : esc(o.bezeichnung), neu ? '' : `${esc(o.nr)} · Kunde <a href="#/kunden/${kd?.id}">${esc(kundenName(kd))}</a>`,
    neu ? '' : `<a class="btn ghost" href="#/auftraege/neu?objekt=${o.id}">+ Auftrag</a><a class="btn ghost" href="#/belege/neu?objekt=${o.id}">+ freier Beleg</a><button class="btn ghost danger" id="del">Löschen</button>`) +
    `<form class="frm" onsubmit="return false">${formular(OBJEKT.slice(0, 1), o)}
      <fieldset class="sec"><legend>Gruppen & Marker</legend><div id="gruppen"></div></fieldset>
      <fieldset class="sec"><legend>Kontakte</legend><div id="kontakte"></div><button type="button" class="btn s ghost" id="koadd">+ Kontakt</button></fieldset>
      ${formular(OBJEKT.slice(1), o)}</form>
    ${neu ? '' : `<h2>Ansprechpartner</h2>${aps.length ? `<div class="tw"><table class="list"><tbody>${aps.map(a => `<tr><td>${esc(a.vorname)} ${esc(a.nachname)}</td><td>${esc(nameOf(db.config.funktionen, a.funktionId))}</td><td>${esc(a.telefon || a.mobil)}</td><td>${esc(a.email)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mut">Zuordnung beim Kunden unter „Ansprechpartner“.</p>'}
    <h2>Aufträge</h2>${tabelle([{ l: 'Nr.', v: a => a.nr }, { l: 'Titel', v: a => a.titel }, { l: 'Art', v: a => a.art === 'vertrag' ? 'Vertrag' : 'Einzel' }, { l: 'Status', v: a => nameOf(db.config.auftragsstatus, a.statusId) }],
      db.auftraege.filter(a => a.objektId === o.id), a => '#/auftraege/' + a.id)}
    <h2>Belege</h2>${tabelle([{ l: 'Datum', v: b => dDE(b.datum) }, { l: 'Art', v: b => artName(b.art) }, { l: 'Nummer', v: b => b.nr || '—' }, { l: 'Status', v: belegStatus, html: true }, { l: 'Betrag', v: b => eur(belegSumme(b)), r: true }],
      neuesteZuerst(db.belege.filter(b => b.objektId === o.id)), b => '#/belege/' + b.id)}`}`;
  detailRahmen(el, 'objekte', o.id);

  const gruppen = () => {
    const fehlt = ausAuftraegen(), vorschlag = alleMarker().filter(m => !o.marker.includes(m));
    $('#gruppen', el).innerHTML = `<div class="g4"><div class="fld w4"><span class="pl-l">Leistungsgruppen</span><div class="chips">${leistungsgruppen().map(g => `<label class="chk"><input type="checkbox" data-gruppe="${esc(g.id)}"${o.leistungsgruppen.includes(g.id) ? ' checked' : ''}> ${esc(g.name)}</label>`).join('')}</div>
        ${fehlt.length ? `<button type="button" class="btn s ghost gr-auto" data-uebernehmen>Aus den Aufträgen übernehmen: ${esc(fehlt.map(g => g.name).join(', '))}</button>` : ''}</div>
      <div class="fld w4"><label for="mkneu">Marker</label><div class="mks">${o.marker.map((m, i) => `<span class="mk">${esc(m)}<button type="button" data-mkweg="${i}" aria-label="Marker ${esc(m)} entfernen">✕</button></span>`).join('')}
        <input id="mkneu" list="mkliste" maxlength="40" placeholder="Marker schreiben, Enter" autocomplete="off" enterkeyhint="done"><button type="button" class="btn s ghost" data-mkadd>Hinzufügen</button></div>
        <datalist id="mkliste">${vorschlag.map(m => `<option value="${esc(m)}">`).join('')}</datalist></div></div>`;
  };
  const markerDazu = fokus => {
    const i = $('#mkneu', el), neue = i.value.split(',').map(t => t.trim()).filter(Boolean); if (!neue.length) return;
    neue.forEach(t => { const m = alleMarker().find(x => x.toLowerCase() === t.toLowerCase()) || t; if (!o.marker.some(x => x.toLowerCase() === m.toLowerCase())) o.marker.push(m); });
    gruppen(); mark(); if (fokus) $('#mkneu', el).focus();
  };
  const kontakte = () => {
    $('#kontakte', el).innerHTML = o.kontakte.map((k, i) => `<div class="ko">
      ${feld({ k: 'datum', l: 'Datum', t: 'date' }, k.datum, `kontakte.${i}.datum`)}${feld({ k: 'art', l: 'Art', t: 'select', opts: 'cfg:kontaktarten' }, k.art, `kontakte.${i}.art`)}
      ${feld({ k: 'notiz', l: 'Notiz', ph: 'Was wurde besprochen?' }, k.notiz, `kontakte.${i}.notiz`)}${feld({ k: 'wieder', l: 'Wieder melden am', t: 'date' }, k.wieder, `kontakte.${i}.wieder`)}
      <button type="button" class="btn s ghost danger" data-koweg="${i}" aria-label="Kontakt vom ${dDE(k.datum)} entfernen">✕</button></div>`).join('') || '<p class="mut">Noch keine Kontakte. Trag hier Anrufe, E-Mails und Besuche ein.</p>';
  };
  gruppen(); kontakte();
  const abw = () => ['rechnungsadresse', 'lieferadresse'].forEach(p => $$(`[data-k^="${p}."]:not([data-k$="abweichend"])`, el).forEach(i => i.closest('.fld').classList.toggle('aus', !o[p].abweichend)));
  binde($('form', el), o, (k) => { mark(); if (k.endsWith('abweichend')) abw(); });
  abw(); klickbar(el);
  const form = $('form', el);
  form.addEventListener('change', e => {
    const g = e.target.dataset.gruppe; if (!g) return;
    o.leistungsgruppen = e.target.checked ? [...o.leistungsgruppen, g] : o.leistungsgruppen.filter(x => x !== g);
    gruppen(); mark(); $(`[data-gruppe="${CSS.escape(g)}"]`, el).focus();
  });
  form.addEventListener('keydown', e => { if (e.target.id === 'mkneu' && (e.key === 'Enter' || e.key === ',')) { e.preventDefault(); markerDazu(true); } });
  form.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('uebernehmen' in b.dataset) { o.leistungsgruppen.push(...ausAuftraegen().map(g => g.id)); gruppen(); mark(); }
    else if ('mkadd' in b.dataset) markerDazu(true);
    else if (b.dataset.mkweg) { o.marker.splice(Number(b.dataset.mkweg), 1); gruppen(); mark(); $('#mkneu', el).focus(); }
    else if (b.dataset.koweg) { o.kontakte.splice(Number(b.dataset.koweg), 1); kontakte(); mark(); }
    else if (b.id === 'koadd') { o.kontakte.unshift({ id: uid('ko'), datum: today(), art: db.config.kontaktarten[0]?.id || '', notiz: '', wieder: '' }); kontakte(); mark(); $('[data-k="kontakte.0.notiz"]', el).focus(); }
  });
  if (!neu) $('#del').onclick = async () => {
    if (db.auftraege.some(a => a.objektId === o.id) || db.belege.some(b => b.objektId === o.id)) return toast('Objekt hat Aufträge oder Belege.', 'err');
    if (confirm('Objekt löschen?')) { await del('objekte', o.id); state.dirty = false; go('#/objekte'); }
  };
  const mark = speicherLeiste(el, async () => { markerDazu(); await put('objekte', clone(o)); if (neu) go('#/objekte/' + o.id); });
}

// =============================== Artikel ===============================
export function artikelListe(el) {
  el.innerHTML = kopf('Artikel', `${db.artikel.length} Einträge`, `${suche()}<a class="btn" href="#/artikel/neu">+ Artikel</a>`) +
    tabelle([{ l: 'Nr.', v: a => a.nr }, { l: 'Bezeichnung', v: a => a.bezeichnung }, { l: 'Art', v: a => nameOf(db.config.artikelarten, a.artId) }, { l: 'Gruppe', v: a => nameOf(db.config.artikelgruppen, a.gruppeId) },
      { l: 'Einh.', v: a => nameOf(db.config.einheiten, a.einheitId) }, { l: 'EK', v: a => num2(a.ek), r: true }, { l: 'VK', v: a => num2(a.vk), r: true },
      { l: 'Marge', v: a => a.vk ? Math.round((a.vk - a.ek) / a.vk * 100) + ' %' : '', r: true }, { l: 'Bestand', v: a => a.bestand ?? '', r: true }], db.artikel, a => '#/artikel/' + a.id);
  filterbar(el); klickbar(el);
}

export function artikelDetail(el, [id]) {
  const neu = id === 'neu';
  const a = neu ? { id: uid('a'), nr: '', bezeichnung: '', artId: 'leistung', gruppeId: '', einheitId: 'std', ek: 0, vk: 0, mwstId: '19', langtext: '', aktiv: true } : clone(byId(db.artikel, id));
  if (!a) { el.innerHTML = '<p>Artikel nicht gefunden.</p>'; return; }
  el.innerHTML = kopf(neu ? 'Neuer Artikel' : esc(a.bezeichnung), neu ? '' : esc(a.nr), neu ? '' : '<button class="btn ghost danger" id="del">Löschen</button>') +
    `<p class="hinweis" id="marge"></p><form class="frm" onsubmit="return false">${formular(ARTIKEL, a)}</form>
    ${neu ? '' : `<h2>Verwendung</h2>${tabelle([{ l: 'Nr.', v: x => x.nr }, { l: 'Auftrag', v: x => x.titel }, { l: 'Menge', v: x => num2(x.positionen.filter(p => p.artikelId === a.id).reduce((s, p) => s + (Number(p.menge) || 0), 0)), r: true }],
      db.auftraege.filter(x => x.positionen.some(p => p.artikelId === a.id)), x => '#/auftraege/' + x.id)}`}`;
  detailRahmen(el, 'artikel', a.id); klickbar(el);
  const marge = () => $('#marge').textContent = a.vk ? `Rohertrag ${eur(a.vk - a.ek)} je Einheit · Marge ${Math.round((a.vk - a.ek) / a.vk * 100)} %` + (a.minuten ? ` · ${eur(a.vk / a.minuten * 60)} je Stunde` : '') : '';
  binde($('form', el), a, () => { mark(); marge(); }); marge();
  if (!neu) $('#del').onclick = async () => { if (confirm('Artikel löschen? Bestehende Positionen behalten ihre Werte.')) { await del('artikel', a.id); state.dirty = false; go('#/artikel'); } };
  const mark = speicherLeiste(el, async () => {
    if (!a.nr) { toast('Artikelnummer fehlt', 'err'); throw new Error(); }
    await put('artikel', clone(a)); if (neu) go('#/artikel/' + a.id);
  });
}

// =============================== Aufträge ===============================
export function auftraegeListe(el) {
  el.innerHTML = kopf('Aufträge & Verträge', `${db.auftraege.length} Einträge`, `${suche()}<a class="btn" href="#/auftraege/neu">+ Auftrag</a>`) +
    tabelle([{ l: 'Nr.', v: a => a.nr }, { l: 'Titel', v: a => a.titel }, { l: 'Objekt', v: a => byId(db.objekte, a.objektId)?.bezeichnung || '' },
      { l: 'Kunde', v: a => kundenName(byId(db.kunden, byId(db.objekte, a.objektId)?.kundeId)) }, { l: 'Art', v: a => a.art === 'vertrag' ? badge('Vertrag', 'blau') : 'Einzel', html: true },
      { l: 'Status', v: a => nameOf(db.config.auftragsstatus, a.statusId) }, { l: 'Netto', v: a => eur(berechne(a.positionen, 'normal', db.config).netto), r: true }], db.auftraege, a => '#/auftraege/' + a.id);
  filterbar(el); klickbar(el);
}

export function auftragDetail(el, [id], q) {
  const neu = id === 'neu';
  const a = neu ? { id: uid('au'), nr: `AU-${today().slice(0, 4)}-${String(db.auftraege.length + 1).padStart(3, '0')}`, objektId: q.get('objekt') || db.objekte[0]?.id, titel: '', art: 'einzel', statusId: 'anfrage',
    datum: today(), von: '', bis: '', bestellnr: '', steuerfallId: '', zahlungsbedingungId: '', notiz: '', positionen: [] } : clone(byId(db.auftraege, id));
  if (!a) { el.innerHTML = '<p>Auftrag nicht gefunden.</p>'; return; }
  const objekt = () => byId(db.objekte, a.objektId), kunde = () => byId(db.kunden, objekt()?.kundeId);
  const arten = db.config.belegarten;
  const monat = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const belege = db.belege.filter(b => b.auftragId === a.id);
  el.innerHTML = kopf(neu ? 'Neuer Auftrag' : esc(a.titel || a.nr), neu ? '' : `${esc(a.nr)} · <a href="#/objekte/${a.objektId}">${esc(objekt()?.bezeichnung)}</a> · ${esc(kundenName(kunde()))}`,
    neu ? '' : '<button class="btn ghost danger" id="del">Löschen</button>') +
    `<form class="frm" onsubmit="return false">${formular(AUFTRAG, a)}</form>
     <h2>Positionen</h2><div id="pos"></div>
     ${neu ? '' : `<div class="card belegbox" data-tab="Beleg erzeugen"><h3>Beleg erzeugen</h3><p class="mut">Erzeugt einen Entwurf, den du prüfen und dann festschreiben kannst. Lieferschein enthält nur Material.</p>
       <div class="acts left">${arten.filter(x => x.id !== 'GS').map(x => `<button class="btn s ${x.id === 'RE' ? '' : 'ghost'}" data-beleg="${x.id}">${esc(x.name)}</button>`).join('')}</div>
       <div class="acts left vertragszeile"${a.art === 'vertrag' ? '' : ' hidden'}><label class="mut">Monatsrechnung für</label><input type="month" id="monat" value="${monat}"><button class="btn s" data-beleg="RE" data-monat="1">Monatsrechnung erzeugen</button></div></div>
       <h2>Belege</h2>${tabelle([{ l: 'Datum', v: b => dDE(b.datum) }, { l: 'Art', v: b => artName(b.art) }, { l: 'Nummer', v: b => b.nr || '—' }, { l: 'Zeitraum', v: b => b.leistungVon ? dDE(b.leistungVon) + '–' + dDE(b.leistungBis) : '' }, { l: 'Status', v: belegStatus, html: true }, { l: 'Betrag', v: b => eur(belegSumme(b)), r: true }], neuesteZuerst(belege), b => '#/belege/' + b.id)}`}`;
  detailRahmen(el, 'auftraege', a.id);
  const steuerfall = () => a.steuerfallId || objekt()?.steuerfallId || 'normal';
  let pe = positionsEditor($('#pos', el), a.positionen, { vertrag: a.art === 'vertrag', auftrag: a, steuerfall, kunde, onChange: () => mark() });
  binde($('form', el), a, k => {
    mark();
    if (k === 'art') {
      const neuEl = document.createElement('div'); neuEl.id = 'pos'; $('#pos', el).replaceWith(neuEl);
      pe = positionsEditor(neuEl, a.positionen, { vertrag: a.art === 'vertrag', auftrag: a, steuerfall, kunde, onChange: () => mark() });
      const vz = $('.vertragszeile', el); if (vz) vz.hidden = a.art !== 'vertrag';
    }
    if (['steuerfallId', 'objektId', 'von', 'bis', 'datum'].includes(k)) pe.render();
  });
  klickbar(el);
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-beleg]'); if (!b) return;
    if (state.dirty) { await put('auftraege', clone(a)); state.dirty = false; $('#dirty').textContent = ''; }
    const beleg = ausAuftrag(db, a, b.dataset.beleg, b.dataset.monat ? { monat: $('#monat').value } : {});
    if (b.dataset.monat && !beleg.positionen.some(p => p.typ === 'artikel')) return toast('Laut Plan gibt es in diesem Monat keine Einsätze.', 'err');
    if (!beleg.positionen.length) return toast('Keine passenden Positionen (Lieferschein braucht Material-Positionen).', 'err');
    await put('belege', beleg); go('#/belege/' + beleg.id);
  });
  if (!neu) $('#del').onclick = async () => { if (belege.length) return toast('Auftrag hat Belege.', 'err'); if (confirm('Auftrag löschen?')) { await del('auftraege', a.id); state.dirty = false; go('#/auftraege'); } };
  const mark = speicherLeiste(el, async () => { await put('auftraege', clone(a)); if (neu) go('#/auftraege/' + a.id); });
}

// =============================== Belege ===============================
export function belegeListe(el, _, q) {
  const art = q.get('art') || '';
  const list = neuesteZuerst(db.belege.filter(b => !art || b.art === art));
  el.innerHTML = kopf('Belege', 'Angebote, Auftragsbestätigungen, Lieferscheine, Rechnungen', `${suche()}<a class="btn" href="#/belege/neu">+ freier Beleg</a>`) +
    `<div class="tabs">${[['', 'Alle'], ...db.config.belegarten.map(a => [a.id, a.name])].map(([id, n]) => `<a href="#/belege${id ? '?art=' + id : ''}"${id === art ? ' aria-current="page"' : ''}>${esc(n)} <small>${db.belege.filter(b => !id || b.art === id).length.toLocaleString('de-DE')}</small></a>`).join('')}</div>` +
    tabelle([{ l: 'Datum', v: b => dDE(b.datum) }, { l: 'Art', v: b => artName(b.art) }, { l: 'Nummer', v: b => b.nr || '—' }, { l: 'Kunde', v: belegKunde },
      { l: 'Betreff', v: b => b.titel }, { l: 'Status', v: b => belegStatus(b) + (b.bezahlt ? ' ' + badge('bezahlt', 'gruen') : ''), html: true }, { l: 'Brutto', v: b => eur(belegSumme(b)), r: true }], list, b => '#/belege/' + b.id);
  filterbar(el); klickbar(el);
}

export function belegNeu(el, _, q) {
  el.innerHTML = kopf('Freier Beleg', 'Ohne Auftrag – Positionen frei erfassen') +
    `<form class="frm" onsubmit="return false"><div class="g4">
      ${feld({ k: 'art', l: 'Belegart', t: 'select', opts: 'cfg:belegarten', w: 2 }, 'RE')}
      ${feld({ k: 'objektId', l: 'Objekt (bestimmt Kunde und Anschriften)', t: 'select', opts: d => d.objekte.map(o => [o.id, `${o.nr} · ${o.bezeichnung}`]), w: 2 }, q.get('objekt') || db.objekte[0]?.id)}
     </div><div class="acts left"><button class="btn" id="mk">Entwurf anlegen</button></div></form>`;
  $('#mk').onclick = async () => { const b = leererBeleg(db, $('[data-k="art"]').value, $('[data-k="objektId"]').value); await put('belege', b); go('#/belege/' + b.id); };
}

export function belegDetail(el, [id]) {
  const b0 = byId(db.belege, id); if (!b0) { el.innerHTML = '<p>Beleg nicht gefunden.</p>'; return; }
  return b0.status === 'entwurf' ? belegEntwurf(el, clone(b0)) : belegAnsicht(el, b0);
}

function belegEntwurf(el, b) {
  const art = byId(db.config.belegarten, b.art);
  const objekt = byId(db.objekte, b.objektId), kunde = () => byId(db.kunden, b.kundeId);
  const vorschau = () => nummerFuer(db, b).nr;
  el.innerHTML = kopf(`${esc(art.name)} – Entwurf`, `${esc(kundenName(kunde()))} · ${esc(objekt?.bezeichnung || '')}${b.auftragId ? ` · <a href="#/auftraege/${b.auftragId}">Auftrag</a>` : ''}`,
    `<button class="btn ghost danger" id="del">Entwurf löschen</button><button class="btn ghost" id="pv">Vorschau</button><button class="btn" id="fix">Festschreiben</button>`) +
    `<p class="hinweis">Voraussichtliche Nummer: <b id="nrv">${esc(vorschau())}</b>. Endgültig vergeben wird sie beim Festschreiben. Danach ist der Beleg unveränderbar (GoBD); Korrekturen per Gutschrift/Storno.</p>
     <form class="frm" onsubmit="return false">${formular(BELEG_KOPF, b)}</form><h2>Positionen</h2><div id="pos"></div><div id="pvw"></div>`;
  const steuerfall = () => kontext(b, db).steuerfall.id;
  positionsEditor($('#pos', el), b.positionen, { steuerfall, kunde, onChange: () => mark() });
  binde($('form', el), b, k => { mark(); if (k === 'datum') $('#nrv').textContent = vorschau(); });
  $('#del').onclick = async () => { if (confirm('Entwurf löschen?')) { await del('belege', b.id); state.dirty = false; go(b.auftragId ? '#/auftraege/' + b.auftragId : '#/belege'); } };
  $('#pv').onclick = () => { const v = $('#pvw'); v.innerHTML = v.innerHTML ? '' : `<h2>Vorschau</h2><div class="paper">${dokument(b, kontext(b, db))}</div>`; };
  $('#fix').onclick = async () => {
    if (!b.positionen.some(p => p.typ === 'artikel')) return toast('Keine Positionen.', 'err');
    if (!confirm(`${art.name} jetzt festschreiben? Voraussichtliche Nummer: ${vorschau()}`)) return;
    const knopf = $('#fix'); if (knopf.disabled) return; knopf.disabled = true;
    let fest; try { fest = await schreibeFest(b); } catch (e) { knopf.disabled = false; return toast(`Nicht festgeschrieben: ${e.message}`, 'err'); }
    state.dirty = false; toast(`${art.name} ${fest.nr} festgeschrieben`); window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
  const mark = speicherLeiste(el, async () => { await put('belege', clone(b)); });
}

function belegAnsicht(el, b) {
  const k = b.snapshot, art = k.art || byId(db.config.belegarten, b.art);
  const istRE = !!art.untdid;
  const folge = db.config.belegarten.filter(x => x.id !== b.art);
  el.innerHTML = kopf(`${esc(art.name)} ${esc(b.nr)}`, `${esc(k.kunde?.name || '')} · ${dDE(b.datum)} · ${belegStatus(b)}${b.bezahlt ? ' ' + badge('bezahlt ' + dDE(b.bezahlt), 'gruen') : ''}`,
    `<button class="btn ghost" id="print">Drucken / PDF</button>${istRE ? '<button class="btn" id="xml">E-Rechnung (XML)</button>' : ''}`) +
    `<div class="split"><div class="paper">${dokument(b, k)}</div><aside class="side-card">
      ${istRE ? `<div class="card"><h3>ZUGFeRD / E-Rechnung</h3>
        <div class="fld"><label>Profil</label><select id="prof">${Object.entries(PROFILE).map(([id, p]) => `<option value="${id}">${esc(p.name)}</option>`).join('')}</select></div>
        <div id="pruef"></div><div class="acts left"><button class="btn s" id="xml2">XML herunterladen</button><button class="btn s ghost" id="xmlz">XML anzeigen</button></div>
        <p class="mut small">PDF/A-3 mit eingebetteter XML folgt im nächsten Schritt. Die XML allein ist bereits eine gültige E-Rechnung (CII).</p></div>` : ''}
      <div class="card"><h3>Weiter</h3><p class="mut small">Kopie als neuer Entwurf:</p><div class="acts left">${folge.map(x => `<button class="btn s ghost" data-copy="${x.id}">→ ${esc(x.name)}</button>`).join('')}</div></div>
      ${istRE && b.status === 'gebucht' ? `<div class="card"><h3>Zahlung</h3>${b.bezahlt ? `<p>Bezahlt am ${dDE(b.bezahlt)}</p><button class="btn s ghost" id="unpaid">Zahlung zurücknehmen</button>` : `<p class="mut small">Fällig ${dDE(k.zahlung.faellig)}</p><button class="btn s" id="paid">Als bezahlt markieren</button>`}</div>` : ''}
      ${b.status === 'gebucht' ? '<div class="card"><h3>Storno</h3><p class="mut small">Markiert den Beleg als storniert. Für Rechnungen zusätzlich eine Rechnungskorrektur anlegen.</p><button class="btn s ghost danger" id="storno">Stornieren</button></div>' : ''}
      <div class="card"><h3>Bezüge</h3><p class="small">${k.auftrag ? `Auftrag <a href="#/auftraege/${k.auftrag.id}">${esc(k.auftrag.nr)}</a><br>` : ''}${k.objekt ? `Objekt <a href="#/objekte/${k.objekt.id}">${esc(k.objekt.nr)}</a><br>` : ''}${k.kunde ? `Kunde <a href="#/kunden/${k.kunde.id}">${esc(k.kunde.nr)}</a><br>` : ''}${b.vorgaengerId ? `Vorgänger <a href="#/belege/${b.vorgaengerId}">${esc(byId(db.belege, b.vorgaengerId)?.nr || 'Entwurf')}</a>` : ''}</p></div>
    </aside></div><div id="xmlv"></div>`;
  $('#print').onclick = () => window.print();
  if (istRE) {
    const run = () => erzeugeXML(b, k, $('#prof').value, db);
    const pr = () => { const r = run(); $('#pruef').innerHTML = (r.fehler.length ? `<div class="msg err"><b>${r.fehler.length} Fehler – Datei wäre ungültig:</b><ul>${r.fehler.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>` : '<div class="msg ok">Pflichtangaben vollständig ✓</div>') +
      (r.hinweise.length ? `<div class="msg warn"><b>Hinweise:</b><ul>${r.hinweise.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''); return r; };
    pr(); $('#prof').onchange = () => { pr(); if ($('#xmlv').innerHTML) $('#xmlz').click(); };
    const dl = () => { const r = pr(); if (r.fehler.length && !confirm('Die Prüfung meldet Fehler. Trotzdem herunterladen?')) return; download(`${b.nr}_${$('#prof').value}.xml`, r.xml); };
    $('#xml').onclick = dl; $('#xml2').onclick = dl;
    $('#xmlz').onclick = () => { const v = $('#xmlv'); v.innerHTML = `<h2>XML (${esc(PROFILE[$('#prof').value].name)})</h2><pre class="xml">${esc(run().xml)}</pre>`; v.scrollIntoView({ behavior: 'smooth' }); };
  }
  el.addEventListener('click', async e => {
    const c = e.target.closest('[data-copy]'); if (!c) return;
    const nb = kopiereBeleg(db, { ...b, positionen: b.positionen }, c.dataset.copy); nb.snapshot = null;
    if (!nb.positionen.length) return toast('Keine passenden Positionen für diese Belegart.', 'err');
    await put('belege', nb); go('#/belege/' + nb.id);
  });
  const upd = async f => { const x = byId(db.belege, b.id); f(x); await put('belege', x); window.dispatchEvent(new HashChangeEvent('hashchange')); };
  $('#paid') && ($('#paid').onclick = () => upd(x => x.bezahlt = today()));
  $('#unpaid') && ($('#unpaid').onclick = () => upd(x => delete x.bezahlt));
  $('#storno') && ($('#storno').onclick = () => confirm('Beleg stornieren?') && upd(x => x.status = 'storniert'));
}

/** A4-Belegdarstellung (Druck). Lieferschein: Lieferanschrift, ohne Preise. */
export function dokument(b, k) {
  const art = k.art, F = k.firma, preise = art.mitPreisen !== false;
  const an = art.nurMaterial ? k.lieferadresse : k.rechnungsadresse;
  const s = k.summen, einh = id => byId(k.einheiten, id)?.name || id;
  const ap = k.kunde?.ansprechpartner;
  const zeilen = b.positionen.map((p, i) => {
    const z = s.zeilen[i] || {}, nr = k.posNr[i];
    if (p.typ === 'titel') return `<tr class="d-titel"><td>${nr}</td><td colspan="${preise ? 5 : 3}"><b>${esc(p.bezeichnung)}</b></td></tr>`;
    if (p.typ === 'text') return `<tr class="d-text"><td></td><td colspan="${preise ? 5 : 3}">${esc(p.bezeichnung).replace(/\n/g, '<br>')}</td></tr>`;
    if (p.typ === 'zwischensumme') return preise ? `<tr class="d-zs"><td></td><td colspan="4">${esc(p.bezeichnung)}</td><td class="r">${num2(z.zwischensumme)}</td></tr>` : '';
    const opt = (p.flag || 'normal') !== 'normal' ? ` <em>(${p.flag === 'alternativ' ? 'Alternativposition' : 'Bedarfsposition'} – nicht in der Summe)</em>` : '';
    return `<tr><td>${nr}</td><td><b>${esc(p.bezeichnung)}</b>${opt}${p.langtext ? `<div class="lt">${esc(p.langtext).replace(/\n/g, '<br>')}</div>` : ''}<div class="anr">${esc(p.nr || '')}</div></td>
      <td class="r">${num2(p.menge)}</td><td>${esc(einh(p.einheitId))}</td>${preise ? `<td class="r">${num2(p.preis)}${p.rabatt ? `<div class="anr">−${num2(p.rabatt)} %</div>` : ''}</td><td class="r">${num2(z.summe)}</td>` : ''}</tr>`;
  }).join('');
  const info = [['Nummer', b.nr || 'ENTWURF'], ['Datum', dDE(b.datum)], ['Kunden-Nr.', k.kunde?.nr], ['Objekt', k.objekt ? `${k.objekt.nr}` : ''],
    ['Leistung', b.leistungVon ? `${dDE(b.leistungVon)}${b.leistungBis && b.leistungBis !== b.leistungVon ? ' – ' + dDE(b.leistungBis) : ''}` : ''],
    ['Ihre Bestellung', b.bestellnr], ['Leitweg-ID', k.kunde?.leitwegId], ['Ansprechpartner', ap ? `${ap.vorname} ${ap.nachname}` : '']].filter(x => x[1]);
  return `<div class="doc">
    <div class="d-head"><div class="d-logo">${esc(F.name)}</div><div class="d-abs">${esc(F.strasse)} · ${esc(F.plz)} ${esc(F.ort)}<br>${esc(F.telefon)} · ${esc(F.email)}</div></div>
    <div class="d-adr"><div class="d-absz">${esc(F.name)} · ${esc(F.strasse)} · ${esc(F.plz)} ${esc(F.ort)}</div>
      ${an.anrede ? esc(an.anrede) + '<br>' : ''}<b>${esc(an.name)}</b><br>${an.zusatz ? esc(an.zusatz) + '<br>' : ''}${esc(an.strasse)}<br>${esc(an.plz)} ${esc(an.ort)}${an.land && an.land !== 'DE' ? '<br>' + esc(an.land) : ''}</div>
    <table class="d-info">${info.map(([a, v]) => `<tr><td>${esc(a)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
    <h2 class="d-tit">${esc(art.name)} ${esc(b.nr || '')}</h2>
    <p class="d-betr"><b>${esc(b.titel || '')}</b>${k.objektadresse && !art.nurMaterial ? `<br>Leistungsort: ${esc(k.objektadresse.name)}, ${esc(k.objektadresse.strasse)}, ${esc(k.objektadresse.plz)} ${esc(k.objektadresse.ort)}` : ''}</p>
    ${b.kopftext ? `<p>${esc(b.kopftext).replace(/\n/g, '<br>')}</p>` : ''}
    <table class="d-pos"><thead><tr><th>Pos</th><th>Bezeichnung</th><th class="r">Menge</th><th>Einh.</th>${preise ? '<th class="r">Einzel €</th><th class="r">Gesamt €</th>' : ''}</tr></thead><tbody>${zeilen}</tbody></table>
    ${preise ? `<table class="d-sum"><tr><td>Summe netto</td><td class="r">${eur(s.netto)}</td></tr>
      ${s.steuern.map(g => `<tr><td>${g.kat === 'AE' || g.kat === 'E' ? 'Umsatzsteuer 0 %' : `zzgl. ${num2(g.satz)} % USt. auf ${eur(g.basis)}`}</td><td class="r">${eur(g.betrag)}</td></tr>`).join('')}
      <tr class="tot"><td>Gesamtbetrag</td><td class="r">${eur(s.brutto)}</td></tr></table>` : ''}
    ${k.steuerfall?.kategorie !== 'S' && k.steuerfall?.hinweis ? `<p class="d-hin"><b>${esc(k.steuerfall.hinweis)}</b>${k.steuerfall.kategorie === 'AE' && k.kunde?.ustId ? ` USt-IdNr. Leistungsempfänger: ${esc(k.kunde.ustId)}` : ''}</p>` : ''}
    ${art.untdid && k.zahlung?.text ? `<p>${esc(k.zahlung.text)}</p>` : ''}
    ${b.fusstext ? `<p>${esc(b.fusstext).replace(/\n/g, '<br>')}</p>` : ''}
    <div class="d-foot"><div>${esc(F.name)}<br>${esc(F.strasse)}<br>${esc(F.plz)} ${esc(F.ort)}</div><div>GF: ${esc(F.geschaeftsfuehrer)}<br>${esc(F.registergericht)} ${esc(F.hrb)}<br>USt-IdNr. ${esc(F.ustId)}</div><div>${esc(F.bank)}<br>IBAN ${esc(F.iban)}<br>BIC ${esc(F.bic)}</div></div>
  </div>`;
}

// =============================== Einstellungen ===============================
export function einstellungen(el, [tab = 'firma']) {
  const gruppe = CFG_GRUPPEN.find(([, l]) => l.some(([k]) => k === tab)) || CFG_GRUPPEN[0];
  const titel = gruppe[1].find(([k]) => k === tab)?.[1] || 'Firmendaten';
  el.innerHTML = kopf('Einstellungen', 'Konfigurierbare Listen und Felder – alles hier landet in config.json') +
    `<div class="cfgwrap"><nav class="cfgnav" aria-label="Einstellungen">${CFG_GRUPPEN.map(([g, l]) => `<div class="cg${g === gruppe[0] ? ' auf' : ''}"><p>${esc(g)}</p>${
      l.map(([k, n]) => `<a href="#/einstellungen/${k}"${k === tab ? ' aria-current="page"' : ''}>${esc(n)}${k !== 'firma' && Array.isArray(db.config[k]) ? `<small>${db.config[k].length}</small>` : ''}</a>`).join('')}</div>`).join('')}
      <select class="cfgsel" aria-label="Bereich wählen">${CFG_GRUPPEN.map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(([k, n]) => `<option value="${k}"${k === tab ? ' selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}</select></nav>
    <div class="cfgbody"><p class="cfgpfad">${esc(gruppe[0])}</p><h2 class="cfgtit">${esc(titel)}</h2><div id="cfg"></div></div></div>`;
  $('.cfgsel', el).onchange = e => go('#/einstellungen/' + e.target.value);
  const box = $('#cfg', el);
  const c = clone(db.config);
  if (tab === 'firma') {
    box.innerHTML = `<form class="frm" onsubmit="return false">${formular(FIRMA, c.firma)}</form>`;
    binde($('form', box), c.firma, () => mark());
  } else {
    const def = CFG_LISTEN[tab]; if (!def) { box.innerHTML = '<p>Unbekannt.</p>'; return; }
    const list = c[tab];
    const render = () => {
      box.innerHTML = (def.info ? `<p class="hinweis">${esc(def.info)}</p>` : '') +
        `<div class="tw"><table class="cfg"><thead><tr><th>Schlüssel</th>${def.spalten.map(s => `<th>${esc(s.l)}</th>`).join('')}<th></th></tr></thead><tbody>${list.map((r, i) => `<tr>
          <td><input data-k="${i}.id" value="${esc(r.id)}" class="key"></td>${def.spalten.map(s => `<td>${cell(s, r[s.k], `${i}.${s.k}`)}</td>`).join('')}
          <td><button class="btn s ghost danger" data-rm="${i}">✕</button></td></tr>`).join('')}</tbody></table></div>
        <div class="acts left"><button class="btn s ghost" id="add">+ Eintrag</button></div>` +
        (tab === 'belegarten' ? nummernVorschau(c) : '');
    };
    const cell = (s, v, k) => {
      if (s.t === 'check') return `<input type="checkbox" data-k="${k}" data-t="check"${v ? ' checked' : ''}>`;
      if (s.t === 'select') return `<select data-k="${k}">${optionen(s.opts).map(([a, b]) => `<option value="${esc(a)}"${String(v) === String(a) ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
      if (s.t === 'textarea') return `<textarea data-k="${k}" rows="2">${esc(v)}</textarea>`;
      return `<input data-k="${k}" data-t="${s.t || 'text'}"${s.t === 'num' ? ' type="number" step="any"' : ''} value="${esc(v ?? '')}">`;
    };
    render();
    box.addEventListener('click', e => {
      if (e.target.id === 'add') { list.push({ id: 'neu' + (list.length + 1), name: '' }); render(); mark(); }
      const rm = e.target.closest('[data-rm]'); if (rm && confirm('Eintrag entfernen? Datensätze, die ihn verwenden, zeigen dann nur noch den Schlüssel.')) { list.splice(Number(rm.dataset.rm), 1); render(); mark(); }
    });
    binde(box, list, () => { mark(); if (tab === 'belegarten') { const nv = $('#nv', box); if (nv) nv.outerHTML = nummernVorschau(c); } });
  }
  const mark = speicherLeiste(el, async () => {
    if (tab !== 'firma') { const ids = c[tab].map(r => r.id); if (new Set(ids).size !== ids.length || ids.some(i => !i)) { toast('Schlüssel müssen eindeutig und gefüllt sein', 'err'); throw new Error(); } }
    db.config = c; await save('config');
  });
}

function nummernVorschau(c) {
  const ctx = { datum: today(), filiale: byId(c.filialen, c.firma.standardFilialeId)?.kuerzel || 'SN', kundennr: '10001', objektnr: 'OB-0001' };
  return `<div id="nv"><h2>Vorschau & Zählerstände</h2>${c.belegarten.flatMap(a => pruefeSchema(a, c.belegarten).map(w => `<div class="msg warn"><b>${esc(a.name)}:</b> ${esc(w)}</div>`)).join('')}<div class="tw"><table class="list"><thead><tr><th>Belegart</th><th>Schema</th><th>nächste Nummer</th><th class="r">Zähler aktuell</th></tr></thead><tbody>${
    c.belegarten.map(a => { let nr; try { nr = naechsteNummer(c, a.id, ctx); } catch (e) { nr = { nr: 'Fehler', key: '' }; }
      return `<tr><td>${esc(a.name)}</td><td><code>${esc(a.schema)}</code></td><td><code>${esc(nr.nr)}</code></td><td class="r">${c.zaehler?.[nr.key] ?? 0} <span class="mut">(${esc(nr.key)})</span></td></tr>`; }).join('')}</tbody></table></div>
    <p class="mut small">Vorschau mit Kunde 10001, Objekt OB-0001, Filiale ${esc(ctx.filiale)}, heutigem Datum.</p></div>`;
}

// =============================== Daten ===============================
let erzeugung = null; // laufende Simulation { anteil, text }, bleibt beim Seitenwechsel erhalten
function starteSimulation(zeige) {
  const w = new Worker(new URL('./simulation-worker.js', import.meta.url), { type: 'module' });
  erzeugung = { anteil: 0, text: 'Kunden, Objekte und Aufträge werden angelegt …' };
  const ende = fehler => { w.terminate(); erzeugung = null; if (fehler) toast('Simulation fehlgeschlagen: ' + fehler, 'err'); else toast('Simulation ist fertig'); zeige(); };
  w.onmessage = ({ data: d }) => { if (d.fertig) ende(); else if (d.fehler) ende(d.fehler); else { erzeugung = d; zeige(); } };
  w.onerror = e => ende(e.message || 'Der Browser konnte sie nicht starten.');
  w.postMessage({ heute: today() }); zeige();
}

/** Karte „Großer Betrieb“: Simulation erzeugen, öffnen, verlassen */
async function simulationsKarte(box) {
  const zahl = n => n.toLocaleString('de-DE'), wechsle = sim => { waehleBestand(sim); location.hash = '#/'; location.reload(); };
  const zeige = async () => {
    if (!box.isConnected) return;
    const lauf = box.querySelector('progress');
    if (erzeugung && lauf) { lauf.value = erzeugung.anteil; box.querySelector('[data-text]').textContent = erzeugung.text; return; }
    const info = simulation || (erzeugung ? null : await simulationsInfo());
    const inhalt = info ? `<p>${zahl(info.anzahl.kunden)} Kunden, ${zahl(info.anzahl.objekte)} Objekte, ${zahl(info.anzahl.auftraege)} Aufträge und ${zahl(info.anzahl.belege)} Belege. Monatsrechnungen von ${info.von.split('-').reverse().join('/')} bis ${info.bis.split('-').reverse().join('/')}, Stand ${dDE(info.stand)}.</p>` : '';
    box.innerHTML = '<h3>Simulation: großer Betrieb</h3>' + (simulation ? `${inhalt}<p class="mut small">Du bist gerade in der Simulation. Änderungen hier berühren deine eigenen Daten nicht.</p><button class="btn" data-sim="zu">Zurück zu meinen Daten</button>`
      : erzeugung ? `<p data-text role="status">${esc(erzeugung.text)}</p><progress max="1" value="${erzeugung.anteil}" aria-label="Fortschritt der Simulation"></progress>`
      : `${inhalt || '<p>600 Objekte und 1.300 Aufträge, davon 1.000 Verträge mit Monatsrechnung, drei Jahre zurück. Alle Kunden und Beträge sind erfunden.</p>'}<p class="mut small">Liegt getrennt von deinen eigenen Daten und braucht etwa 100 MB Speicher in diesem Browser.</p>
        <div class="acts left">${info ? '<button class="btn" data-sim="auf">Simulation öffnen</button><button class="btn ghost" data-sim="neu">Neu erzeugen</button><button class="btn ghost danger" data-sim="weg">Löschen</button>' : '<button class="btn" data-sim="neu">Simulation erzeugen</button>'}</div>`);
  };
  box.addEventListener('click', async e => {
    const was = e.target.closest('[data-sim]')?.dataset.sim;
    if (was === 'auf') wechsle(true);
    else if (was === 'zu') wechsle(false);
    else if (was === 'neu') { if (!$('[data-sim="weg"]', box) || confirm('Die vorhandene Simulation wird ersetzt, auch deine Änderungen darin. Neu erzeugen?')) starteSimulation(() => { const b = $('#simbox'); if (b) b.dispatchEvent(new Event('stand')); }); }
    else if (was === 'weg' && confirm('Simulation löschen? Deine eigenen Daten bleiben erhalten.')) { await loescheSimulation(); zeige(); }
  });
  box.addEventListener('stand', zeige);
  await zeige();
}

export function daten(el) {
  const sim = !!simulation;
  el.innerHTML = kopf('Daten', 'Heute JSON im Browser – später MySQL') +
    `<div class="card" id="simbox"></div>
    <div class="card"><h3>Speicherort</h3><p>${sim ? 'Die Simulation liegt in der Datenbank dieses Browsers (IndexedDB), getrennt von deinen eigenen Daten.' : 'Festdaten liegen in <code>t1/data/*.json</code>. Deine Änderungen speichert der Browser lokal (localStorage) – sie sind nur auf diesem Gerät.'}</p>
      <div class="tw"><table class="list"><thead><tr><th>Sammlung</th><th class="r">Datensätze</th><th>Quelle</th></tr></thead><tbody>${SAMMLUNGEN.map(n => `<tr><td>${n}</td><td class="r">${(Array.isArray(db[n]) ? db[n].length : Object.keys(db[n]).length).toLocaleString('de-DE')}</td><td>${sim ? badge('Simulation', 'blau') : lokal.has(n) ? badge('lokal geändert', 'gelb') : badge('Festdaten', '')}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h3>Sichern & übertragen</h3><div class="acts left"><button class="btn" id="exp">Alles exportieren (JSON)</button>${sim ? '' : '<label class="btn ghost">Importieren <input type="file" id="imp" accept=".json" hidden></label>'}</div>
      <p class="mut small">${sim ? 'Die Exportdatei der Simulation ist rund 170 MB groß.' : 'Export-Datei aufbewahren – Browserdaten können verloren gehen. Einzelne Sammlungen als Festdaten übernehmen: die Datei aufteilen und nach <code>t1/data/</code> legen.'}</p>
      <div class="acts left">${SAMMLUNGEN.map(n => `<button class="btn s ghost" data-dl="${n}">${n}.json</button>`).join('')}</div></div>
    ${sim ? '' : '<div class="card"><h3>Zurücksetzen</h3><p>Verwirft alle lokalen Änderungen und lädt wieder die Festdaten.</p><button class="btn ghost danger" id="rst">Auf Festdaten zurücksetzen</button></div>'}`;
  simulationsKarte($('#simbox', el));
  const name = sim ? 't1-simulation' : 't1-export';
  $('#exp').onclick = () => download(`${name}-${today()}.json`, exportAlles(), 'application/json');
  el.addEventListener('click', e => { const d = e.target.closest('[data-dl]'); if (d) download(d.dataset.dl + '.json', exportSammlung(d.dataset.dl), 'application/json'); });
  if (sim) return;
  $('#imp').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await importAlles(JSON.parse(await f.text())); toast('Import fertig'); daten(el); } catch (err) { toast('Import fehlgeschlagen: ' + err.message, 'err'); } };
  $('#rst').onclick = async () => { if (confirm('Alle lokalen Änderungen verwerfen?')) { await zuruecksetzen(); location.reload(); } };
}
