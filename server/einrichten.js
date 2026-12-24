// Legt die Datenbank an: Tabellen, Daten, Schutz-Trigger.
//   npm run einrichten                    mit den Demodaten aus data/
//   npm run einrichten -- export.json     mit einer Datei aus T1 → Daten → Exportieren
// Eine Datenbank, in der schon Tabellen liegen, wird nicht angefasst.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import mysql from 'mysql2/promise';
import { ergaenze, SAMMLUNGEN } from '../js/store.js';
import { berechne } from '../js/calc.js';
import { NAME, zugang, spalte } from './datenbank.js';

const lies = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
export const demodaten = () => Object.fromEntries(SAMMLUNGEN.map(n => [n, JSON.parse(lies(`../data/${n}.json`))]));

export async function einrichten(name, daten) {
  const c = await mysql.createConnection({ ...zugang(), multipleStatements: true });
  try {
    await c.query(`CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(name)} CHARACTER SET utf8mb4`);
    await c.changeUser({ database: name });
    if ((await c.query('SHOW TABLES'))[0].length) throw new Error(`In der Datenbank „${name}“ liegen schon Tabellen. Es wurde nichts geändert.`);
    await c.query(lies('../sql/schema.sql'));
    await c.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
    await c.beginTransaction();
    await fuelle(c, daten);
    await c.commit();
    // Die Trigger kommen zuletzt, weil sie auch das Einspielen fertiger Belege verhindern würden.
    // DELIMITER versteht nur das mysql-Programm, deshalb hier von Hand trennen.
    for (const t of lies('../sql/schutz.sql').split('DELIMITER //')[1].split('DELIMITER ;')[0].split('END//')) if (t.includes('CREATE TRIGGER')) await c.query(t + 'END');
  } finally { await c.end(); }
}

const TABELLEN = {
  kunde: ['id', 'nr', 'typ', 'anredeId', 'firma', 'vorname', 'nachname', 'zusatz', 'strasse', 'plz', 'ort', 'land', 'telefon', 'email', 'web', 'ustId', 'steuernr', 'gruppeId', 'rabatt', 'preislisteId', 'status', 'notizen',
    'kontoinhaber', 'iban', 'bic', 'bank', 'sepaMandatRef', 'sepaMandatDatum', 'sepaArt', 'zahlungsbedingungId', 'kreditlimit', 'debitorKonto', 'leitwegId', 'geaendert'],
  ansprechpartner: ['id', 'kundeId', 'sortierung', 'anredeId', 'vorname', 'nachname', 'funktionId', 'abteilung', 'telefon', 'mobil', 'email', 'geburtstag', 'haupt'],
  objekt: ['id', 'nr', 'kundeId', 'bezeichnung', 'gruppeId', 'objektartId', 'filialeId', 'status', 'flaeche', 'zugang', 'notizen', 'steuerfallId', 'zahlungsbedingungId', 'leistungsgruppen', 'marker', 'objektadresse', 'rechnungsadresse', 'lieferadresse', 'geaendert'],
  objekt_kontakt: ['id', 'objektId', 'datum', 'artId', 'notiz', 'wieder'],
  artikel: ['id', 'nr', 'bezeichnung', 'langtext', 'artId', 'gruppeId', 'einheitId', 'ek', 'vk', 'mwstId', 'lieferant', 'lieferantArtNr', 'minuten', 'bestand', 'ean', 'aktiv', 'geaendert'],
  auftrag: ['id', 'nr', 'objektId', 'titel', 'art', 'statusId', 'datum', 'von', 'bis', 'bestellnr', 'steuerfallId', 'zahlungsbedingungId', 'notiz', 'geaendert'],
  beleg: ['id', 'art', 'nr', 'status', 'datum', 'auftragId', 'objektId', 'kundeId', 'titel', 'bestellnr', 'leistungVon', 'leistungBis', 'steuerfallId', 'zahlungsbedingungId', 'kopftext', 'fusstext', 'vorgaengerId', 'bezahlt', 'snapshot', 'netto', 'steuer', 'brutto', 'erstellt', 'gebucht', 'geaendert'],
  position: ['id', 'auftragId', 'belegId', 'sortierung', 'typ', 'artikelId', 'nr', 'bezeichnung', 'langtext', 'menge', 'einheitId', 'preis', 'rabatt', 'mwstId', 'artId', 'flag', 'intervallId', 'gruppeId', 'plan']
};
const ZEIT = ['geaendert', 'erstellt', 'gebucht'];

async function rein(c, tabelle, zeilen) {
  const felder = TABELLEN[tabelle], wert = (z, k) => {
    const v = z[k];
    if (v === undefined || v === null || v === '') return null;
    if (ZEIT.includes(k)) return new Date(v).toISOString().slice(0, 19).replace('T', ' ');
    return typeof v === 'object' ? JSON.stringify(v) : v;
  };
  for (let i = 0; i < zeilen.length; i += 500) {
    // Fehlende Werte bekommen den Vorgabewert der Spalte.
    const teil = zeilen.slice(i, i + 500).map(z => '(' + felder.map(k => { const v = wert(z, k); return v === null ? 'DEFAULT' : c.escape(v); }).join(',') + ')');
    await c.query(`INSERT INTO \`${tabelle}\` (${felder.map(spalte).join(',')}) VALUES ${teil.join(',')}`);
  }
}

async function fuelle(c, db) {
  ergaenze(db);
  const { firma, zaehler, version, ...listen } = db.config;
  await c.query('INSERT INTO firma (id, daten) VALUES (1, ?)', [JSON.stringify(firma)]);
  for (const [liste, l] of Object.entries(listen)) if (Array.isArray(l)) for (const [i, { id, ...daten }] of l.entries()) await c.query('INSERT INTO cfg_liste VALUES (?, ?, ?, ?)', [liste, id, i, JSON.stringify(daten)]);
  for (const [k, stand] of Object.entries(zaehler || {})) await c.query('INSERT INTO zaehler VALUES (?, ?)', [k, stand]);

  await rein(c, 'kunde', db.kunden.map(k => ({ ...k, ...k.finanzen })));
  await rein(c, 'ansprechpartner', db.kunden.flatMap(k => (k.ansprechpartner || []).map((a, i) => ({ ...a, haupt: !!a.haupt, kundeId: k.id, sortierung: i }))));
  await rein(c, 'objekt', db.objekte.map(o => ({ objektadresse: {}, rechnungsadresse: {}, lieferadresse: {}, ...o })));
  await rein(c, 'objekt_kontakt', db.objekte.flatMap(o => o.kontakte.map(k => ({ ...k, objektId: o.id, artId: k.art }))));
  const gibtEs = new Set(db.objekte.map(o => o.id));
  for (const a of db.kunden.flatMap(k => k.ansprechpartner || [])) for (const o of a.objektIds || []) if (gibtEs.has(o)) await c.query('INSERT INTO ansprechpartner_objekt VALUES (?, ?)', [a.id, o]);
  await rein(c, 'artikel', db.artikel);
  await rein(c, 'auftrag', db.auftraege);
  await rein(c, 'beleg', db.belege.map(b => ({ ...b, ...(b.snapshot ? b.snapshot.summen || berechne(b.positionen, b.steuerfallId, db.config) : {}) })));
  // In T1 ist die id einer Position nur innerhalb ihres Auftrags oder Belegs eindeutig, in der Tabelle überall.
  const vergeben = new Set(), eindeutig = (x, p) => { const id = vergeben.has(p.id) ? `${x.id}-${p.id}` : p.id; vergeben.add(id); return id; };
  const pos = (l, bezug) => l.flatMap(x => x.positionen.map((p, i) => ({ ...p, id: eindeutig(x, p), [bezug]: x.id, sortierung: i })));
  await rein(c, 'position', [...pos(db.auftraege, 'auftragId'), ...pos(db.belege, 'belegId')]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const datei = process.argv[2], daten = datei ? JSON.parse(fs.readFileSync(datei, 'utf8')) : demodaten();
    await einrichten(NAME, daten);
    console.log(`Datenbank „${NAME}“ ist eingerichtet: ${daten.kunden.length} Kunden, ${daten.belege.length} Belege.`);
  } catch (e) { console.error(e.code === 'ECONNREFUSED' ? 'Keine Verbindung zur Datenbank. Läuft MySQL in XAMPP?' : e.message); process.exitCode = 1; }
}
