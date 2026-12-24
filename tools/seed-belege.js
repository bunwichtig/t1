// Erzeugt data/belege.json aus den Festdaten (geschriebene Demo-Belege) – node tools/seed-belege.js
import fs from 'node:fs';
import { ausAuftrag, festschreiben, kopiereBeleg } from '../js/beleg.js';
const L = n => JSON.parse(fs.readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const db = { config: L('config'), kunden: L('kunden'), objekte: L('objekte'), artikel: L('artikel'), auftraege: L('auftraege'), belege: [] };
db.config.zaehler = { 'AN|2026': 7, 'AB|2026': 3, 'LS|2026': 4, 'RE|2026': 41, 'GS|2026': 0 };
const au = id => db.auftraege.find(a => a.id === id);
const fix = (b, datum, id) => { b.datum = datum; b.id = id; b.erstellt = datum + 'T09:00:00.000Z'; festschreiben(db, b); b.gebucht = datum + 'T09:05:00.000Z'; db.belege.push(b); return b; };
let n = 0; const pid = b => { b.positionen.forEach(p => p.id = 'bp' + (++n)); return b; };
fix(pid(ausAuftrag(db, au('au4'), 'RE')), '2026-07-27', 'b4');                       // Schule
fix(pid(ausAuftrag(db, au('au1'), 'RE', { monat: '2026-10' })), '2026-11-02', 'b1');  // Vertrag Okt
fix(pid(ausAuftrag(db, au('au5'), 'LS')), '2026-11-13', 'b8');                       // Lieferschein Material
fix(pid(ausAuftrag(db, au('au5'), 'RE')), '2026-11-16', 'b5');                       // § 13b
fix(pid(ausAuftrag(db, au('au1'), 'RE', { monat: '2026-11' })), '2026-12-01', 'b2');  // Vertrag Nov
fix(pid(ausAuftrag(db, au('au3'), 'RE', { monat: '2026-11' })), '2026-12-01', 'b3');  // Treppenhaus Nov
// Praxis: Angebot (mit Bedarfs-/Alternativpositionen) + Lieferschein Material
const an = fix(pid(ausAuftrag(db, au('au2'), 'AN')), '2026-12-10', 'b6');
// Entwurf einer Auftragsbestätigung aus dem Angebot (noch nicht festgeschrieben)
const ab = pid(kopiereBeleg(db, an, 'AB')); ab.id = 'b7'; ab.datum = '2026-12-19'; ab.erstellt = '2026-12-19T10:00:00.000Z'; db.belege.push(ab);
// Zwei Rechnungen sind bezahlt, damit die Statistik alle drei Umsatzarten zeigt
for (const [id, d] of [['b4', '2026-08-10'], ['b1', '2026-11-14']]) db.belege.find(b => b.id === id).bezahlt = d;
fs.writeFileSync(new URL('../data/belege.json', import.meta.url), JSON.stringify(db.belege, null, 1));
const cfg = L('config'); cfg.zaehler = db.config.zaehler;
fs.writeFileSync(new URL('../data/config.json', import.meta.url), JSON.stringify(cfg, null, 2) + '\n');
console.log(db.belege.map(b => `${b.id} ${b.art} ${b.nr || '(Entwurf)'} ${b.snapshot?.summen.brutto ?? ''}`).join('\n'));
