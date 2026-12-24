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
  document.body.classList.remove('menu');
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
$('#burger').onclick = () => document.body.classList.toggle('menu');

// Erst nach dem Laden auf Seitenwechsel hören, vorher fehlen die Daten
bestandsAdapter().then(init).then(() => { window.addEventListener('hashchange', route); route(); aktuellHalten(() => !V.state.dirty && !document.querySelector('dialog[open]')); }).catch(e => { $('#view').innerHTML = `<div class="msg err">Daten konnten nicht geladen werden: ${e.message}</div>`; });
