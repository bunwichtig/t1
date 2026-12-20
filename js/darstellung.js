// Darstellung: 3 Layouts × 10 Optiken. Farben/Formen stehen in css/app.css ([data-optik], [data-layout]),
// hier nur Liste, Schriften (werden bei Bedarf nachgeladen) und der Umschalter.
import { esc } from './util.js';

export const LAYOUTS = [
  { id: 'a', name: 'Seitenleiste', text: 'Navigation links, viel Platz für Formulare' },
  { id: 'b', name: 'Menüband', text: 'Module als Reiter oben, dichte Listen' },
  { id: 'c', name: 'Schiene', text: 'Symbolleiste links, Inhalt auf Arbeitsfläche' }
];

// farben: [Hintergrund, Fläche, Akzent, Schrift] – nur für die Vorschau im Umschalter
export const OPTIKEN = [
  { id: 'glasklar', name: 'Glasklar', font: 'Instrument+Sans:wght@400;500;600;700', farben: ['#eef4f9', '#ffffff', '#1667b0', '#0d2236'] },
  { id: 'kachel', name: 'Kachel', font: 'IBM+Plex+Sans:wght@400;500;600;700', farben: ['#f3f6f6', '#ffffff', '#0b7a75', '#13302f'] },
  { id: 'nachtschicht', name: 'Nachtschicht', font: 'Manrope:wght@400;500;600;700;800', farben: ['#0f1622', '#172131', '#f2a93b', '#e8edf5'] },
  { id: 'seife', name: 'Seife', font: 'Nunito:wght@400;600;700;800', farben: ['#f7f1fb', '#ffffff', '#8b4fd1', '#2e1f40'] },
  { id: 'hanse', name: 'Hanse', font: 'Source+Serif+4:opsz,wght@8..60,500;8..60,600;8..60,700&family=Source+Sans+3:wght@400;500;600;700', farben: ['#eef0f3', '#ffffff', '#a8322a', '#14233c'] },
  { id: 'werkhalle', name: 'Werkhalle', font: 'Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700', farben: ['#dfe0dc', '#f4f4f1', '#f3c300', '#1b1c1e'] },
  { id: 'klassik', name: 'Klassik-ERP', font: 'Noto+Sans:wght@400;500;600;700', farben: ['#e6e8eb', '#ffffff', '#0b4f9c', '#1a1a1a'] },
  { id: 'minze', name: 'Minze', font: 'DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700', farben: ['#eef6f1', '#ffffff', '#21885b', '#12291e'] },
  { id: 'formular', name: 'Formular', font: 'IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+Condensed:wght@400;500;600;700', farben: ['#ffffff', '#ffffff', '#c8261e', '#111111'] },
  { id: 'tiefsee', name: 'Tiefsee', font: 'Space+Grotesk:wght@400;500;600;700', farben: ['#08222b', '#0e2f3a', '#4fd1dc', '#dff4f6'] }
];

const KEY = 't1:darstellung';
const geladen = new Set();

function schrift(o) {
  if (geladen.has(o.id)) return; geladen.add(o.id);
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?family=${o.font}&display=swap`;
  document.head.appendChild(l);
}

export function lesen() {
  const q = new URLSearchParams(location.search);
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  const layout = LAYOUTS.some(l => l.id === q.get('layout')) ? q.get('layout') : (s.layout || 'a');
  const optik = OPTIKEN.some(o => o.id === q.get('optik')) ? q.get('optik') : (s.optik || 'glasklar');
  return { layout, optik };
}

export function anwenden({ layout, optik }) {
  const o = OPTIKEN.find(x => x.id === optik) || OPTIKEN[0];
  schrift(o);
  document.documentElement.dataset.optik = o.id;
  document.documentElement.dataset.layout = layout;
  try { localStorage.setItem(KEY, JSON.stringify({ layout, optik: o.id })); } catch (e) {}
}

/** Umschalter-Panel in der Kopfzeile */
export function umschalter(btn, panel) {
  const render = () => {
    const s = lesen();
    panel.innerHTML = `<div class="dp-h"><b>Darstellung</b><button type="button" class="x" data-zu aria-label="Schließen">✕</button></div>
      <p class="dp-l">Layout</p><div class="dp-lay">${LAYOUTS.map(l => `<button type="button" data-layout="${l.id}" aria-pressed="${s.layout === l.id}">
        <span class="mini mini-${l.id}"><i></i><i></i><i></i></span><b>${esc(l.name)}</b><small>${esc(l.text)}</small></button>`).join('')}</div>
      <p class="dp-l">Optik</p><div class="dp-opt">${OPTIKEN.map(o => `<button type="button" data-optik="${o.id}" aria-pressed="${s.optik === o.id}" title="${esc(o.name)}">
        <span class="sw" style="background:${o.farben[0]}"><i style="background:${o.farben[1]}"></i><i style="background:${o.farben[2]}"></i><em style="color:${o.farben[3]}">Aa</em></span>${esc(o.name)}</button>`).join('')}</div>
      <p class="dp-hint">Link mit dieser Ansicht: <code>?layout=${s.layout}&amp;optik=${s.optik}</code></p>`;
  };
  btn.addEventListener('click', () => { const auf = panel.hidden; panel.hidden = !auf; btn.setAttribute('aria-expanded', auf); if (auf) render(); });
  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-zu')) { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); return; }
    const s = lesen();
    if (b.dataset.layout) s.layout = b.dataset.layout;
    if (b.dataset.optik) s.optik = b.dataset.optik;
    // URL-Parameter entfernen, sonst überschreiben sie die Auswahl
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    anwenden(s); render();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; btn.focus(); } });
  document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) panel.hidden = true; });
}
