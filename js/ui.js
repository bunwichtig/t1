// Generische Bausteine: Formular aus Schema, Bindung an ein Objekt, Tabellen, Meldungen.
import { esc, getP, setP, num } from './util.js';
import { db } from './store.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function optionen(opts, leer) {
  let list = [];
  if (typeof opts === 'function') list = opts(db);
  else if (typeof opts === 'string' && opts.startsWith('cfg:')) list = (db.config[opts.slice(4)] || []).map(o => [o.id, o.name]);
  else list = opts || [];
  return (leer ? [['', '–']] : []).concat(list);
}

export function feld(f, v, pfad = f.k) {
  const id = 'f_' + pfad.replace(/\W/g, '_') + '_' + Math.random().toString(36).slice(2, 6);
  const attr = `id="${id}" data-k="${esc(pfad)}" data-t="${f.t || 'text'}"${f.req ? ' required' : ''}${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}`;
  let input;
  switch (f.t) {
    case 'select': input = `<select ${attr}>${optionen(f.opts, f.leer).map(([o, l]) => `<option value="${esc(o)}"${String(v ?? '') === String(o) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; break;
    case 'textarea': input = `<textarea ${attr} rows="3">${esc(v)}</textarea>`; break;
    case 'check': return `<label class="chk w${f.w || 1}"><input type="checkbox" ${attr}${v ? ' checked' : ''}> ${esc(f.l)}</label>`;
    case 'num': case 'money': case 'pct': input = `<input type="number" step="any" inputmode="decimal" ${attr} value="${v ?? ''}">`; break;
    case 'date': input = `<input type="date" ${attr} value="${esc(v)}">`; break;
    default: input = `<input type="${f.t === 'email' ? 'email' : f.t === 'tel' ? 'tel' : 'text'}" ${attr} value="${esc(v)}">`;
  }
  return `<div class="fld w${f.w || 1}"><label for="${id}">${esc(f.l)}</label>${input}</div>`;
}

export function formular(sections, obj, prefix = '') {
  return sections.map(s => `<fieldset class="sec"><legend>${esc(s.titel)}</legend><div class="g4">${
    s.felder.map(f => feld(f, getP(obj, f.k), prefix + f.k)).join('')}</div></fieldset>`).join('');
}

export function wert(el) {
  const t = el.dataset.t;
  if (t === 'check') return el.checked;
  if (t === 'num' || t === 'money' || t === 'pct') return el.value === '' ? null : Number(el.value);
  return el.value;
}

/** Bindet alle [data-k] in root live an obj. onChange(pfad) wird nach jeder Änderung gerufen. */
export function binde(root, obj, onChange) {
  const h = e => {
    const el = e.target.closest('[data-k]'); if (!el || !root.contains(el) || el.dataset.frei) return;
    setP(obj, el.dataset.k, wert(el)); onChange && onChange(el.dataset.k, el, e.type);
  };
  root.addEventListener('input', h); root.addEventListener('change', h);
}

// ---------- Tabellen ----------
// Lange Listen zeigen zuerst SEITE Zeilen, der Rest kommt auf Knopfdruck. Die Suche geht immer über alle Zeilen,
// deshalb merkt sich jede Tabelle ihre Daten bis zum nächsten Seitenwechsel.
const SEITE = 200, tabellen = new Map();
let tabNr = 0;
export const leereTabellen = () => tabellen.clear();
const ganz = n => n.toLocaleString('de-DE');
const zeile = (t, z) => `<tr data-href="${esc(t.href(z))}" tabindex="0">${t.spalten.map(s => `<td class="${s.r ? 'r' : ''}">${s.html ? s.v(z) : esc(s.v(z))}</td>`).join('')}</tr>`;
const rest = t => t.treffer.length > t.bis ? `<span>${ganz(t.bis)} von ${ganz(t.treffer.length)} Einträgen</span><button type="button" class="btn s ghost" data-mehr>Weitere ${ganz(Math.min(SEITE, t.treffer.length - t.bis))} anzeigen</button>` : '';

export function tabelle(spalten, zeilen, href) {
  if (!zeilen.length) return '<p class="leer">Keine Einträge.</p>';
  const id = String(++tabNr), t = { spalten, zeilen, href, treffer: zeilen, bis: SEITE }; tabellen.set(id, t);
  return `<div class="tw" data-tabelle="${id}"><table class="list"><thead><tr>${spalten.map(s => `<th class="${s.r ? 'r' : ''}">${esc(s.l)}</th>`).join('')}</tr></thead><tbody>${
    zeilen.slice(0, SEITE).map(z => zeile(t, z)).join('')}</tbody></table><div class="mehr">${rest(t)}</div></div>`;
}
const klartext = s => s.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[k]));
/** Zeigt in allen Tabellen unter root nur Zeilen, die den Suchtext enthalten */
export function sucheInTabellen(root, text) {
  const s = text.trim().toLowerCase();
  $$('[data-tabelle]', root).forEach(el => {
    const t = tabellen.get(el.dataset.tabelle); if (!t) return;
    if (s) t.texte ??= t.zeilen.map(z => t.spalten.map(sp => sp.html ? klartext(sp.v(z)) : String(sp.v(z) ?? '')).join('\n').toLowerCase());
    t.treffer = s ? t.zeilen.filter((_, i) => t.texte[i].includes(s)) : t.zeilen; t.bis = SEITE;
    $('tbody', el).innerHTML = t.treffer.slice(0, SEITE).map(z => zeile(t, z)).join(''); $('.mehr', el).innerHTML = rest(t);
  });
}
globalThis.document?.addEventListener('click', e => {
  const b = e.target.closest?.('[data-mehr]'), el = b?.closest('[data-tabelle]'), t = el && tabellen.get(el.dataset.tabelle); if (!t) return;
  const von = t.bis; t.bis += SEITE;
  $('tbody', el).insertAdjacentHTML('beforeend', t.treffer.slice(von, t.bis).map(z => zeile(t, z)).join('')); $('.mehr', el).innerHTML = rest(t);
  $$('tbody tr', el)[von]?.focus({ preventScroll: true });
});

export function toast(msg, art = 'ok') {
  const t = document.createElement('div'); t.className = 'toast ' + art; t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.classList.add('weg'), 2600); setTimeout(() => t.remove(), 3100);
}

/** text: Zeichenkette oder Liste von Textstücken */
export function download(name, text, mime = 'application/xml') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text].flat(), { type: mime + ';charset=utf-8' })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export const badge = (txt, art = '') => `<span class="badge ${art}">${esc(txt)}</span>`;
export const n = num;
