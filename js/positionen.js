// Positionseditor für Aufträge und Beleg-Entwürfe.
// Positionstypen: artikel · text · titel · zwischensumme
// Kennzeichen (flag): normal · alternativ · bedarf  (Alternativ/Bedarf zählen nicht in die Summe)
import { esc, eur, num2, uid, r2, byId, today } from './util.js';
import { berechne, nummeriere } from './calc.js';
import { db } from './store.js';
import { optionen } from './ui.js';
import { monatswert, beschreibe, stufeFuer } from './plan.js';
import { planDialog } from './plandialog.js';

const FLAGS = [['normal', 'normal'], ['alternativ', 'Alternativ'], ['bedarf', 'Bedarf']];

export function neuePosition(typ) {
  const p = { id: uid('p'), typ, bezeichnung: '' };
  if (typ === 'artikel') Object.assign(p, { artikelId: '', nr: '', langtext: '', menge: 1, einheitId: 'stk', preis: 0, rabatt: 0, mwstId: '19', artId: 'leistung', flag: 'normal', intervallId: '' });
  if (typ === 'zwischensumme') p.bezeichnung = 'Zwischensumme';
  return p;
}

/**
 * @param el   Container
 * @param pos  Array (wird direkt verändert)
 * @param o    { vertrag:bool, auftrag, readonly:bool, steuerfall:()=>id, kunde:()=>kunde, onChange:()=>void }
 */
export function positionsEditor(el, pos, o = {}) {
  const cfg = db.config;
  const sel = (f, v, opts, i) => `<select data-i="${i}" data-f="${f}">${optionen(opts).map(([a, b]) => `<option value="${esc(a)}"${String(v ?? '') === String(a) ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  const inp = (f, v, i, t = 'text', cls = '') => `<input class="${cls}" type="${t}"${t === 'number' ? ' step="any" inputmode="decimal"' : ''} data-i="${i}" data-f="${f}" value="${esc(v ?? '')}">`;

  function summen() {
    const s = berechne(pos, o.steuerfall ? o.steuerfall() : 'normal', cfg);
    const st = s.steuern.map(g => `<div><span>${g.kat === 'AE' ? 'Reverse Charge § 13b' : g.kat === 'E' ? 'steuerfrei § 19' : 'MwSt. ' + num2(g.satz) + ' %'} auf ${eur(g.basis)}</span><b>${eur(g.betrag)}</b></div>`).join('');
    return { s, html: `<div class="sum"><div><span>Netto</span><b>${eur(s.netto)}</b></div>${st}<div class="tot"><span>Gesamt</span><b>${eur(s.brutto)}</b></div></div>` };
  }

  // Verträge: aktuelle Regel und Knopf zum Monatsplan, direkt unter der Bezeichnung
  const planZeile = (p, i) => `<div class="plz"><button type="button" class="btn s ghost" data-plan="${i}" aria-haspopup="dialog">Monatsplan</button>${p.plan ? `<span>${esc(beschreibe(stufeFuer(p.plan, today().slice(0, 7)), p, cfg))}${p.plan.stufen.some(x => x.ab > today().slice(0, 7)) ? ', später geändert' : ''}</span>` : ''}</div>`;

  function render() {
    const nr = nummeriere(pos), { s, html } = summen();
    const ro = o.readonly;
    const zeile = (p, i) => {
      const act = ro ? '' : `<span class="pact"><button data-a="up" data-i="${i}" title="nach oben">↑</button><button data-a="down" data-i="${i}" title="nach unten">↓</button><button data-a="dup" data-i="${i}" title="kopieren">⧉</button><button data-a="del" data-i="${i}" title="löschen">✕</button></span>`;
      if (p.typ !== 'artikel') {
        const z = s.zeilen[i];
        return `<tr class="pt-${p.typ}"><td class="pnr">${nr[i]}</td><td colspan="${o.vertrag ? 9 : 8}">${ro ? esc(p.bezeichnung) : inp('bezeichnung', p.bezeichnung, i, 'text', 'wide')}</td>
          <td class="r">${p.typ === 'zwischensumme' ? '<b>' + eur(z.zwischensumme) + '</b>' : ''}</td><td>${act}</td></tr>`;
      }
      const z = s.zeilen[i], fl = p.flag || 'normal';
      return `<tr class="pt-artikel${fl !== 'normal' ? ' opt' : ''}">
        <td class="pnr">${nr[i]}</td>
        <td>${ro ? esc(p.nr) : `<input list="t1-artikel" data-i="${i}" data-f="nr" value="${esc(p.nr)}" class="nr" placeholder="Art.-Nr.">`}</td>
        <td class="bez">${ro ? esc(p.bezeichnung) : inp('bezeichnung', p.bezeichnung, i, 'text', 'wide')}
          ${ro ? (p.langtext ? `<div class="lt">${esc(p.langtext)}</div>` : '') : `<textarea data-i="${i}" data-f="langtext" rows="1" placeholder="Langtext …">${esc(p.langtext)}</textarea>`}${o.vertrag && !ro ? planZeile(p, i) : ''}</td>
        <td class="r">${ro ? num2(p.menge) : inp('menge', p.menge, i, 'number', 'n')}</td>
        <td>${ro ? esc(byId(cfg.einheiten, p.einheitId)?.name) : sel('einheitId', p.einheitId, 'cfg:einheiten', i)}</td>
        <td class="r">${ro ? num2(p.preis) : inp('preis', p.preis, i, 'number', 'n')}</td>
        <td class="r">${ro ? (p.rabatt ? num2(p.rabatt) : '') : inp('rabatt', p.rabatt, i, 'number', 'n s')}</td>
        <td>${ro ? esc(byId(cfg.mwst, p.mwstId)?.satz) + ' %' : sel('mwstId', p.mwstId, cfg.mwst.map(m => [m.id, m.satz + ' %']), i)}</td>
        <td>${ro ? (fl !== 'normal' ? fl : '') : sel('flag', fl, FLAGS, i)}</td>
        ${o.vertrag ? `<td>${ro ? esc(byId(cfg.intervalle, p.intervallId)?.name) : p.plan && !p.plan.stufen.some(x => x.art === 'pauschal') ? '<span class="mut small">laut Plan</span>' : sel('intervallId', p.intervallId, [['', '–'], ...optionen('cfg:intervalle')], i)}</td>` : ''}
        <td class="r" data-sum="${i}">${fl === 'normal' ? eur(z.summe) : `<s>${eur(z.summe)}</s>`}</td><td>${act}</td></tr>`;
    };
    el.innerHTML = `<div class="tw"><table class="pos"><thead><tr><th>Pos</th><th>Art.-Nr.</th><th>Bezeichnung / Langtext</th><th class="r">Menge</th><th>Einh.</th><th class="r">Preis €</th><th class="r">Rab. %</th><th>MwSt</th><th>Option</th>${o.vertrag ? '<th>Intervall</th>' : ''}<th class="r">Gesamt</th><th></th></tr></thead>
      <tbody>${pos.map(zeile).join('') || `<tr><td colspan="12" class="leer">Noch keine Positionen.</td></tr>`}</tbody></table></div>
      ${ro ? '' : `<div class="padd"><button data-add="artikel" class="btn s">+ Artikel</button><button data-add="text" class="btn s ghost">+ Text</button><button data-add="titel" class="btn s ghost">+ Titel</button><button data-add="zwischensumme" class="btn s ghost">+ Zwischensumme</button></div>`}
      <div class="sumw">${o.vertrag ? `<p class="mut">Vertrag: Menge je Einsatz. Monatsmenge = Menge × Einsätze, aus dem Intervall (z. B. 3× pro Woche = 13) oder aus dem Monatsplan.<br>Monatsvolumen netto${pos.some(p => p.plan) ? ' im Schnitt' : ''}: <b data-vol>${eur(volumen())}</b></p>` : '<span></span>'}${html}</div>
      <datalist id="t1-artikel">${db.artikel.filter(a => a.aktiv !== false).map(a => `<option value="${esc(a.nr)}">${esc(a.bezeichnung)}</option>`).join('')}</datalist>`;
  }

  const volumen = () => monatswert({ ...o.auftrag, positionen: pos }, cfg);

  function artikelUebernehmen(p, a) {
    const k = o.kunde ? o.kunde() : null;
    const faktor = Number(byId(cfg.preislisten, k?.preislisteId)?.faktor) || 1;
    Object.assign(p, { artikelId: a.id, nr: a.nr, bezeichnung: a.bezeichnung, langtext: a.langtext || '', einheitId: a.einheitId, preis: r2(a.vk * faktor),
      rabatt: Number(k?.rabatt) || 0, mwstId: a.mwstId, artId: a.artId, gruppeId: a.gruppeId });
  }

  el.addEventListener('input', e => {
    const t = e.target, i = Number(t.dataset.i), f = t.dataset.f; if (!f || !pos[i]) return;
    const v = t.type === 'number' ? (t.value === '' ? 0 : Number(t.value)) : t.value;
    pos[i][f] = v;
    if (f === 'nr') { const a = db.artikel.find(x => x.nr === v); if (a && e.inputType !== 'insertText') { artikelUebernehmen(pos[i], a); render(); o.onChange && o.onChange(); return; } }
    if (t.tagName === 'TEXTAREA') { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
    // nur Summen neu, damit der Cursor im Feld bleibt
    const { s, html } = summen();
    el.querySelectorAll('[data-sum]').forEach(td => { const z = s.zeilen[td.dataset.sum]; td.innerHTML = (pos[td.dataset.sum].flag || 'normal') === 'normal' ? eur(z.summe) : `<s>${eur(z.summe)}</s>`; });
    el.querySelector('.sum').outerHTML = html;
    const vol = el.querySelector('[data-vol]'); if (vol) vol.textContent = eur(volumen());
    o.onChange && o.onChange();
  });
  el.addEventListener('change', e => {
    const t = e.target, i = Number(t.dataset.i), f = t.dataset.f; if (!f || !pos[i]) return;
    if (f === 'nr') { const a = db.artikel.find(x => x.nr === t.value); if (a) artikelUebernehmen(pos[i], a); }
    if (t.tagName === 'SELECT' || f === 'nr') { pos[i][f] = t.tagName === 'SELECT' ? t.value : pos[i][f]; render(); o.onChange && o.onChange(); }
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.plan) {
      const p = pos[b.dataset.plan];
      return planDialog(el.closest('.page') || document.body, p, o.auftrag, plan => { if (plan) p.plan = plan; else delete p.plan; render(); o.onChange && o.onChange(); });
    }
    const i = Number(b.dataset.i);
    if (b.dataset.add) pos.push(neuePosition(b.dataset.add));
    else if (b.dataset.a === 'del') pos.splice(i, 1);
    else if (b.dataset.a === 'dup') pos.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(pos[i])), id: uid('p') });
    else if (b.dataset.a === 'up' && i > 0) [pos[i - 1], pos[i]] = [pos[i], pos[i - 1]];
    else if (b.dataset.a === 'down' && i < pos.length - 1) [pos[i + 1], pos[i]] = [pos[i], pos[i + 1]];
    else return;
    render(); o.onChange && o.onChange();
    if (b.dataset.add) el.querySelector('tbody tr:last-child input')?.focus();
  });
  render();
  return { render };
}
