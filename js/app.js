// Einstieg: Daten laden, Hash-Router (#/kunden/k1 …), Navigation.
import { init, lokal, simulation, bestandsAdapter } from './store.js';
import * as V from './views.js';
import { $, $$, leereTabellen } from './ui.js';
import { lesen, anwenden, umschalter } from './darstellung.js';
import { aktuellHalten } from './aktuell.js';

anwenden(lesen());

const ROUTES = {
  '': V.dashboard, kunden: [V.kundenListe, V.kundeDetail], objekte: [V.objekteListe, V.objektDetail],
  artikel: [V.artikelListe, V.artikelDetail], auftraege: [V.auftraegeListe, V.auftragDetail],
  belege: [V.belegeListe, (el, p, q) => p[0] === 'neu' ? V.belegNeu(el, p, q) : V.belegDetail(el, p, q)],
  einstellungen: [V.einstellungen, V.einstellungen], daten: V.daten
};

let aktuell = location.hash;
function route() {
  if (V.state.dirty && location.hash !== aktuell) {
    if (!confirm('Ungespeicherte Änderungen verwerfen?')) { history.replaceState(null, '', aktuell); return; }
    V.state.dirty = false;
  }
  aktuell = location.hash;
  const [pfad, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const [seite, ...params] = pfad.split('/').filter(Boolean);
  const q = new URLSearchParams(qs || '');
  const r = ROUTES[seite || ''];
  leereTabellen();
  const main = $('#view'), el = document.createElement('div');
  el.className = 'page'; el.tabIndex = -1; main.replaceChildren(el);
  el.focus({ preventScroll: true }); // Bild auf/ab und Pfeiltasten scrollen auch die feste Fläche (Layout C)
  $$('#nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#/' + (seite || '')));
  $('#mehr').toggleAttribute('data-aktiv', !!$('#nav-rest [aria-current]')); // am Handy steckt der aktive Eintrag evtl. unter „Mehr“
  const nav = $('#nav'), akt = $('#nav [aria-current]');
  if (akt && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = akt.offsetLeft - (nav.clientWidth - akt.offsetWidth) / 2; // Menüband am Handy
  menue(false);
  try {
    if (!r) el.innerHTML = '<p>Seite nicht gefunden.</p>';
    else if (Array.isArray(r)) (params.length || seite === 'einstellungen' ? r[1] : r[0])(el, params, q);
    else r(el, params, q);
  } catch (e) { console.error(e); el.innerHTML = `<div class="msg err">Fehler: ${e.message}</div>`; }
  main.scrollTop = 0; window.scrollTo(0, 0);
  $('#lokal').hidden = !lokal.size || !!simulation; $('#simulation').hidden = !simulation;
  titelLeiste();
}

/** Am Handy rückt die Überschrift in die Kopfzeile, sobald sie aus dem Bild gescrollt ist */
function titelLeiste() {
  const h = $('#view h1'), top = $('.top'), weg = !!h && h.getBoundingClientRect().bottom <= top.getBoundingClientRect().bottom + 4;
  if (weg) $('#titel').textContent = location.hash.replace(/^#\/?/, '') ? h.textContent : 'Übersicht';
  top.classList.toggle('mit-titel', weg);
}
window.addEventListener('scroll', titelLeiste, { passive: true, capture: true });
window.addEventListener('beforeunload', e => { if (V.state.dirty) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { const b = $('#save'); if (b) { e.preventDefault(); b.click(); } } });
umschalter($('#dp-btn'), $('#dp'));
/** Schublade (Layout A) bzw. „Mehr“ (Layout C) am Handy */
function menue(auf) {
  document.body.classList.toggle('menu', auf);
  $('#mehr').setAttribute('aria-expanded', auf);
}
$('#burger').onclick = $('#mehr').onclick = () => menue(!document.body.classList.contains('menu'));
// Tippen daneben schließt nur und öffnet nicht gleich die Zeile darunter
document.addEventListener('click', e => {
  if (!document.body.classList.contains('menu') || e.target.closest('#burger,#nav')) return;
  e.preventDefault(); e.stopPropagation(); menue(false);
}, true);
$('#nav').addEventListener('click', e => { if (e.target.closest('a')) menue(false); }); // auch beim Eintrag der offenen Seite
matchMedia('(max-width:820px)').addEventListener('change', () => menue(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('menu')) { menue(false); $('#mehr').focus(); } });

// Erst nach dem Laden auf Seitenwechsel hören, vorher fehlen die Daten
bestandsAdapter().then(init).then(() => { window.addEventListener('hashchange', route); route(); aktuellHalten(() => !V.state.dirty && !document.querySelector('dialog[open]')); }).catch(e => { $('#view').innerHTML = `<div class="msg err">Daten konnten nicht geladen werden: ${e.message}</div>`; });
