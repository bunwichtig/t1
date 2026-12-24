// Prüft Monatsplan, Monatsrechnung und Statistik – node --test tools/test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from '../js/plan.js';
import { ausAuftrag, festschreiben, kopiereBeleg } from '../js/beleg.js';
import { berechne } from '../js/calc.js';
import { buchungen, aufteilen, jahresvergleich, AUFTEILUNG, ANSICHTEN } from '../js/statistik.js';
import { ergaenze } from '../js/store.js';

const L = n => JSON.parse(fs.readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const daten = () => Object.fromEntries(['config', 'kunden', 'objekte', 'artikel', 'auftraege', 'belege'].map(n => [n, L(n)]));
const cfg = L('config'), V = { von: '2026-01-01', bis: '' };
const pos = x => ({ id: 'p', typ: 'artikel', bezeichnung: 'Test', langtext: '', menge: 2, einheitId: 'std', preis: 10, rabatt: 0, mwstId: '19', flag: 'normal', intervallId: '3xwoche', ...x });
const plan = (...stufen) => ({ stufen: stufen.map(s => ({ ab: '', menge: null, ...s })), monate: {} });
const tage = (s, ym, a = V) => P.termine(s, a, ym).map(t => Number(t.slice(8)));
const summe = (l, was, f = () => true) => Math.round(l.filter(x => x.was === was && f(x)).reduce((s, x) => s + x.wert, 0) * 100) / 100;

test('Kalenderwochen nach ISO 8601', () => {
  for (const [d, w] of [['2026-12-31', 53], ['2027-01-03', 53], ['2027-01-04', 1], ['2024-12-30', 1], ['2023-01-01', 52], ['2026-06-15', 25]]) assert.equal(P.kalenderwoche(d), w, d);
  assert.equal(P.wochentag('2026-12-24'), 4); assert.equal(P.wochentag('2027-01-03'), 7);
});

test('n-ter Wochentag im Monat', () => {
  const m = x => ({ art: 'monat', modus: 'wochentag', alle: 1, start: '2026-01-01', ...x });
  assert.deepEqual(tage(m({ nte: [3], tage: [1] }), '2027-01'), [18]);
  assert.deepEqual(tage(m({ nte: [2], tage: [2] }), '2027-01'), [12]);
  assert.deepEqual(tage(m({ nte: [1, 3], tage: [1] }), '2027-03'), [1, 15]);
  assert.deepEqual(tage(m({ nte: [5], tage: [1] }), '2027-02'), []);
  assert.deepEqual(tage(m({ nte: [5], tage: [1] }), '2027-03'), [29]);
  assert.deepEqual(tage(m({ nte: [4, -1], tage: [1] }), '2027-02'), [22], 'vierter = letzter zählt nur einmal');
  const alle2 = m({ nte: [3], tage: [1], alle: 2, start: '2027-01-01' });
  assert.deepEqual(['01', '02', '03', '04'].map(x => tage(alle2, '2027-' + x).length), [1, 0, 1, 0]);
});

test('Fester Tag im Monat rutscht in kurzen Monaten auf den Monatsletzten', () => {
  const s = { art: 'monat', modus: 'tag', monatstag: 31, alle: 1 };
  assert.deepEqual(tage(s, '2027-02'), [28]); assert.deepEqual(tage(s, '2028-02'), [29]); assert.deepEqual(tage(s, '2027-01'), [31]);
});

test('Wochenrhythmus läuft über den Jahreswechsel weiter', () => {
  const s = { art: 'woche', alle: 2, tage: [1], start: '2026-12-14' };
  assert.deepEqual(tage(s, '2026-12'), [14, 28]); assert.deepEqual(tage(s, '2027-01'), [11, 25]);
  assert.deepEqual(tage({ art: 'gerade', tage: [1] }, '2027-01'), [11, 25]);
  assert.deepEqual(tage({ art: 'ungerade', tage: [1] }, '2027-01'), [4, 18]);
  assert.deepEqual(tage({ art: 'woche', alle: 1, tage: [], start: '2026-01-01' }, '2027-01'), []);
});

test('Termine enden mit der Laufzeit', () => {
  const s = { art: 'woche', alle: 1, tage: [1], start: '2026-01-01' };
  assert.deepEqual(tage(s, '2027-01', { von: '2027-01-10', bis: '2027-01-20' }), [11, 18]);
  assert.equal(P.monatsStand(pos({ plan: plan({ art: 'fest', anzahl: 5 }) }), { von: '2026-01-01', bis: '2026-12-31' }, '2027-01', cfg).einsaetze, 0);
});

test('Änderung nur für einen Monat oder ab einem Monat', () => {
  const p = pos({ plan: plan({ art: 'fest', anzahl: 8 }) }), e = ym => P.monatsStand(p, V, ym, cfg).einsaetze;
  P.setzeMonat(p.plan, '2027-02', 'einsaetze', 0);
  assert.deepEqual([e('2027-01'), e('2027-02'), e('2027-03')], [8, 0, 8]);
  P.setzeMonat(p.plan, '2027-05', 'einsaetze', 1);
  P.setzeAb(p.plan, '2027-04', 'einsaetze', 6);
  assert.deepEqual([e('2027-02'), e('2027-03'), e('2027-04'), e('2027-05'), e('2028-01')], [0, 8, 6, 6, 6]);
  P.setzeAb(p.plan, '2027-06', 'menge', 3);
  assert.deepEqual(['2027-05', '2027-06'].map(m => P.monatsMenge(P.monatsStand(p, V, m, cfg))), [12, 18]);
  P.setzeMonat(p.plan, '2027-02', 'einsaetze', null); assert.equal(e('2027-02'), 8);
});

test('Ohne Plan rechnet die Monatsrechnung wie bisher', () => {
  const db = daten(), [m] = P.monatsPositionen([pos()], V, '2027-01', cfg);
  assert.equal(m.menge, 26); assert.equal(m.langtext, '(2 × 3× pro Woche)');
  for (const id of ['b1', 'b2', 'b3']) {
    const b = db.belege.find(x => x.id === id), neu = ausAuftrag(db, db.auftraege.find(a => a.id === b.auftragId), 'RE', { monat: b.leistungVon.slice(0, 7) });
    assert.equal(berechne(neu.positionen, 'normal', cfg).netto, b.snapshot.summen.netto, id);
  }
});

test('Monatsrechnung aus dem Plan, leere Abschnitte fallen weg', () => {
  const db = daten(), a = db.auftraege.find(x => x.id === 'au1'), re = m => ausAuftrag(db, a, 'RE', { monat: m }).positionen;
  assert.deepEqual(re('2027-01').filter(p => p.typ === 'artikel').map(p => p.menge), [32.5, 420, 4]); // 13 Termine, 3. Montag, monatlich
  assert.deepEqual(re('2027-02').filter(p => p.typ === 'artikel').map(p => p.nr), ['L1001', 'M2002']);
  assert.ok(re('2027-01').every(p => !('plan' in p)), 'der Plan bleibt beim Auftrag');
  const l = [{ typ: 'titel', bezeichnung: 'A' }, pos({ plan: plan({ art: 'fest', anzahl: 0 }) }), { typ: 'zwischensumme' }, { typ: 'titel', bezeichnung: 'B' }, pos(), { typ: 'zwischensumme' }];
  assert.deepEqual(P.monatsPositionen(l, V, '2027-01', cfg).map(p => p.typ), ['titel', 'artikel', 'zwischensumme']);
});

test('Geplant = berechnet, wenn die Monatsrechnung unverändert festgeschrieben wird', () => {
  const db = daten();
  for (const a of db.auftraege.filter(x => x.art === 'vertrag')) for (let m = 1; m <= 12; m++) { const b = ausAuftrag(db, a, 'RE', { monat: `2027-${String(m).padStart(2, '0')}` }); festschreiben(db, b); db.belege.push(b); }
  const l = buchungen(db, '2027'); assert.ok(summe(l, 'geplant', x => x.monat > 1) > 0);
  const vertraege = new Set(db.auftraege.filter(x => x.art === 'vertrag').map(a => a.objektId));
  for (let m = 1; m <= 12; m++) assert.equal(summe(l, 'geplant', x => x.monat === m && vertraege.has(x.objektId)), summe(l, 'berechnet', x => x.monat === m), 'Monat ' + m);
});

test('Gutschrift zieht ab, Storno zählt nicht, Aufteilung ergibt die Gesamtsumme', () => {
  const db = daten(), b = db.belege.find(x => x.id === 'b1'), vorher = summe(buchungen(db, '2026'), 'berechnet');
  const netto = db.belege.filter(x => x.art === 'RE').reduce((s, x) => s + x.snapshot.summen.netto, 0);
  assert.equal(vorher, Math.round(netto * 100) / 100);
  const gs = kopiereBeleg(db, b, 'GS'); festschreiben(db, gs); db.belege.push(gs);
  assert.equal(summe(buchungen(db, '2026'), 'berechnet'), Math.round((vorher - b.snapshot.summen.netto) * 100) / 100);
  b.status = 'storniert';
  const l = buchungen(db, '2026'); assert.equal(summe(l, 'berechnet'), Math.round((vorher - b.snapshot.summen.netto) * 100) / 100);
  for (const nach of ['kunde', 'kundengruppe', 'objekt', 'objektgruppe', 'objektart', 'filiale', 'auftragsart']) for (const was of ['geplant', 'berechnet', 'bezahlt'])
    assert.equal(Math.round(aufteilen(db, l, nach).reduce((s, z) => s + z[was], 0) * 100), Math.round(summe(l, was) * 100), nach + ' ' + was);
});

test('Leistung und Material teilen den Umsatz ohne Rest, auch in den Gruppen und je Monat', () => {
  const db = daten(), l = buchungen(db, '2026'), cent = n => Math.round(n * 100);
  for (const [a, b] of [['leistung', 'material'], ['leistungsgruppe', 'materialgruppe']]) for (const was of ['geplant', 'berechnet', 'bezahlt']) {
    const zeilen = [...aufteilen(db, l, a), ...aufteilen(db, l, b)];
    assert.equal(cent(zeilen.reduce((s, z) => s + z[was], 0)), cent(summe(l, was)), a + ' ' + was);
    for (const z of zeilen) assert.ok(Math.abs(cent(z.monate.reduce((s, m) => s + m[was], 0)) - cent(z[was])) <= 6, z.name);
  }
  assert.ok(aufteilen(db, l, 'material').length > 0);
});

test('Jede Aufteilung nennt ihre Zeilen beim Namen, ein Gerät in einer Leistungsgruppe steht unter seiner Artikelart', () => {
  const db = daten(); db.artikel.find(a => a.id === 'a13').gruppeId = 'glas';
  const l = [...buchungen(db, '2026'), { was: 'geplant', monat: 1, objektId: 'o4', kundeId: 'k3', auftragsart: 'einzel', artikelId: 'a13', artId: 'geraet', gruppeId: 'glas', wert: 10 }];
  for (const nach of Object.keys(AUFTEILUNG)) for (const z of aufteilen(db, l, nach)) assert.ok(z.name && (z.id || /^(Ohne|Freie)/.test(z.name)), nach + ' ' + z.id);
  assert.ok(aufteilen(db, l, 'materialgruppe').some(z => z.id === 'art:geraet')); assert.ok(!aufteilen(db, l, 'materialgruppe').some(z => z.id === 'glas'));
  const ids = ANSICHTEN.flatMap(([, a]) => a.map(x => x.id)); assert.ok(ids.length >= 15 && new Set(ids).size === ids.length);
});

test('Jahresvergleich zählt nur Monate, die beide Jahre haben', () => {
  const je = { 2025: { 11: 100, 12: 50 }, 2026: { 1: 80, 12: 60 } };
  const buch = j => Object.entries(je[j] || {}).map(([m, wert]) => ({ was: 'berechnet', monat: Number(m), wert }));
  const [neu, alt] = jahresvergleich(['2026', '2025'], buch, '2027-01-05');
  assert.equal(alt.vergleich, undefined); assert.equal(neu.berechnet, 140);
  assert.deepEqual([neu.vergleich.monate, neu.vergleich.jetzt, neu.vergleich.vorher], [1, 60, 50]);
  assert.equal(jahresvergleich(['2026', '2025'], buch, '2026-12-24')[0].vergleich, undefined); // Dezember läuft noch
});

test('Ältere Daten bekommen Objektgruppen, geleerte bleiben leer', () => {
  const db = daten(), soll = db.objekte.map(o => o.gruppeId), liste = db.config.objektgruppen; delete db.config.objektgruppen; db.objekte.forEach(o => delete o.gruppeId); db.objekte[1].gruppeId = '';
  ergaenze(db); soll[1] = '';
  assert.deepEqual(db.objekte.map(o => o.gruppeId), soll); assert.deepEqual(db.config.objektgruppen, liste);
});
