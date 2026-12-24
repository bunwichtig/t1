// Rechnet die Simulation gegen – node --test tools/test-simulation.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { simuliere, arbeitstag, UMFANG } from '../js/simulation.js';
import { berechne } from '../js/calc.js';
import { ausAuftrag } from '../js/beleg.js';
import { buchungen, aufteilen, AUFTEILUNG } from '../js/statistik.js';
import { ergaenze } from '../js/store.js';
import { erzeugeXML } from '../js/zugferd.js';
import { pruefeMod3736 } from '../js/nummern.js';

const L = n => JSON.parse(fs.readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const basis = { config: L('config'), artikel: L('artikel') }, HEUTE = '2026-12-24', klein = { objekte: 40, vertraege: 60, einzel: 20, monate: 4 };
const { db, info } = simuliere(basis, { heute: HEUTE });
const nach = (l, f) => l.reduce((m, x) => m.set(f(x), [...(m.get(f(x)) || []), x]), new Map()), cent = n => Math.round(n * 100);
const auftrag = new Map(db.auftraege.map(a => [a.id, a])), objekt = new Map(db.objekte.map(o => [o.id, o])), kunde = new Map(db.kunden.map(k => [k.id, k]));
const vertraege = db.auftraege.filter(a => a.art === 'vertrag');

test('Umfang: 600 Objekte, 1.300 Aufträge, 1.000 Verträge', () => {
  assert.deepEqual([db.objekte.length, db.auftraege.length, vertraege.length], [600, 1300, 1000]);
  assert.ok(vertraege.every(a => a.statusId === 'aktiv')); assert.deepEqual([info.von, info.bis], ['2023-12', '2026-11']);
});

test('Jeder Vertrag hat in jedem der 36 Monate genau eine gültige Monatsrechnung', () => {
  const je = new Map();
  for (const b of db.belege) if (b.art === 'RE' && b.status === 'gebucht' && auftrag.get(b.auftragId).art === 'vertrag') { const k = b.auftragId + '|' + b.leistungVon.slice(0, 7); je.set(k, (je.get(k) || 0) + 1); }
  assert.equal(je.size, UMFANG.vertraege * UMFANG.monate); assert.ok([...je.values()].every(n => n === 1));
});

test('Bezüge stimmen, Schlüssel sind eindeutig', () => {
  for (const n of ['kunden', 'objekte', 'auftraege', 'belege', 'artikel']) { assert.equal(new Set(db[n].map(x => x.id)).size, db[n].length, n); }
  for (const n of ['kunden', 'objekte', 'auftraege']) assert.equal(new Set(db[n].map(x => x.nr)).size, db[n].length, n);
  assert.ok(db.objekte.every(o => kunde.has(o.kundeId))); assert.ok(db.kunden.every(k => db.objekte.some(o => o.kundeId === k.id)));
  assert.ok(db.auftraege.every(a => objekt.has(a.objektId)));
  assert.ok(db.belege.every(b => auftrag.has(b.auftragId) && b.objektId === auftrag.get(b.auftragId).objektId && b.kundeId === objekt.get(b.objektId).kundeId));
});

test('Nummernkreise laufen lückenlos und in Datumsfolge', () => {
  for (const [k, l] of nach(db.belege.filter(b => b.nr), b => `${b.art}|${b.datum.slice(0, 4)}`)) {
    const z = l.map(b => Number(b.art === 'RE' ? b.nr.slice(-6, -1) : b.art === 'GS' ? b.nr.slice(-6, -1) : b.nr.split('-').pop()));
    assert.ok(z.every((n, i) => n === i + 1), k); assert.equal(db.config.zaehler[k], l.length, k);
    assert.ok(l.every((b, i) => !i || l[i - 1].datum <= b.datum), k);
  }
  assert.equal(new Set(db.belege.filter(b => b.nr).map(b => b.nr)).size, db.belege.filter(b => b.nr).length);
  assert.ok(db.belege.filter(b => b.art === 'RE' && b.nr).every(b => pruefeMod3736(b.nr)));
});

test('Summen im Beleg stimmen mit den Positionen überein', () => {
  for (const b of db.belege) if (b.snapshot) {
    const s = berechne(b.positionen, b.snapshot.steuerfall.id, db.config);
    assert.deepEqual([s.netto, s.steuer, s.brutto], [b.snapshot.summen.netto, b.snapshot.summen.steuer, b.snapshot.summen.brutto], b.nr);
    if (b.art === 'RE') assert.ok(s.netto > 0, b.nr);
  }
});

test('Geteilte Snapshots gehören zum richtigen Kunden, Objekt und Auftrag', () => {
  for (const b of db.belege) if (b.snapshot) {
    const s = b.snapshot, o = objekt.get(b.objektId);
    assert.ok(s.art.id === b.art && s.kunde.id === b.kundeId && s.objekt.id === b.objektId && s.auftrag.id === b.auftragId && s.steuerfall.id === o.steuerfallId && s.objektadresse.strasse === o.objektadresse.strasse, b.nr);
    assert.equal(s.zahlungsbedingung.id, kunde.get(b.kundeId).finanzen.zahlungsbedingungId, b.nr);
  }
});

test('Daten: nichts liegt in der Zukunft, Rechnungen fallen auf Arbeitstage', () => {
  for (const b of db.belege) {
    assert.ok(b.datum <= HEUTE, b.nr); if (b.bezahlt) assert.ok(b.bezahlt >= b.datum && b.bezahlt <= HEUTE, b.nr);
    if (b.art === 'RE') assert.ok(b.leistungBis <= b.datum, b.nr);
    if (b.art === 'RE' && b.status !== 'entwurf') assert.equal(arbeitstag(b.datum), b.datum, b.nr);
  }
  assert.equal(arbeitstag('2024-03-29'), '2024-04-02', 'Karfreitag bis Ostermontag'); assert.equal(arbeitstag('2026-01-01'), '2026-01-02');
});

test('Geplant minus Gutschriften ergibt berechnet, auf den Cent', () => {
  for (const j of ['2024', '2025']) {
    const l = buchungen(db, j).filter(x => x.was !== 'bezahlt'), monat = (m, was) => l.reduce((s, x) => s + (x.monat === m && x.was === was ? cent(x.wert) : 0), 0);
    for (let m = 1; m <= 12; m++) {
      const ym = `${j}-${String(m).padStart(2, '0')}`;
      const abzug = db.belege.filter(b => b.art === 'GS' && b.titel.startsWith('Minderung') && b.leistungVon.startsWith(ym)).reduce((s, b) => s + cent(b.snapshot.summen.netto), 0);
      assert.equal(monat(m, 'berechnet'), monat(m, 'geplant') - abzug, ym);
    }
  }
});

test('Jede Rechnung und Gutschrift ergibt eine E-Rechnung ohne Fehler', () => {
  for (const b of db.belege) if (b.status === 'gebucht' && b.snapshot.art.untdid) assert.deepEqual(erzeugeXML(b, b.snapshot, 'en16931', db).fehler, [], b.nr);
});

test('Dezember lässt sich normal weiterberechnen', () => {
  assert.ok(vertraege.every(a => ausAuftrag(db, a, 'RE', { monat: '2026-12' }).positionen.some(p => p.typ === 'artikel')));
});

test('Gleicher Stichtag, gleicher Betrieb; andere Stichtage gehen auch', () => {
  const ohneZeit = d => JSON.stringify(d.belege.map(({ gebucht, ...b }) => b));
  assert.equal(ohneZeit(simuliere(basis, { heute: HEUTE, umfang: klein }).db), ohneZeit(simuliere(basis, { heute: HEUTE, umfang: klein }).db));
  for (const [heute, bis] of [['2027-01-01', '2026-11'], ['2027-01-04', '2026-12'], ['2028-02-29', '2028-01'], ['2027-05-02', '2027-03']]) {
    const x = simuliere(basis, { heute, umfang: klein }); assert.equal(x.info.bis, bis, heute); assert.ok(x.db.belege.every(b => b.datum <= heute));
    assert.equal(x.db.belege.filter(b => b.art === 'RE' && b.status === 'gebucht' && x.db.auftraege.find(a => a.id === b.auftragId).art === 'vertrag').length, 240, heute);
  }
});

test('Statistik: jede Aufteilung geht auf und kennt alle Namen', () => {
  ergaenze(db);
  const l = buchungen(db, '2026'), ges = was => l.reduce((s, x) => s + (x.was === was ? cent(x.wert) : 0), 0), je = nach => aufteilen(db, l, nach);
  for (const was of ['geplant', 'berechnet', 'bezahlt']) {
    const su = (...n) => n.flatMap(je).reduce((s, z) => s + cent(z[was]), 0);
    for (const n of [['kunde'], ['kundengruppe'], ['objekt'], ['objektgruppe'], ['objektart'], ['filiale'], ['auftragsart'], ['leistung', 'material'], ['leistungsgruppe', 'materialgruppe']]) assert.equal(su(...n), ges(was), n + ' ' + was);
  }
  for (const n of Object.keys(AUFTEILUNG)) if (n !== 'marker') assert.ok(je(n).length && je(n).every(z => !/^(Ohne|Freie)/.test(z.name)), n);
});
