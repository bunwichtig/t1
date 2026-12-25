// Verbindung zu MySQL/MariaDB und Umsetzung der Tabellenzeilen in die Datenform, mit der js/*.js rechnet.
import fs from 'node:fs';
import mysql from 'mysql2/promise';

const env = new URL('.env', import.meta.url);
if (fs.existsSync(env)) process.loadEnvFile(env);

export const NAME = process.env.DB_NAME || 't1';
const host = process.env.DB_HOST || '127.0.0.1', lokal = ['127.0.0.1', 'localhost', '::1'].includes(host);
export const zugang = () => ({
  // MySQL 8 verschickt das Passwort nur verschlüsselt: auf demselben Rechner mit dem Schlüssel des Servers, übers Netz per TLS.
  host, ...(process.env.DB_TLS === 'ja' ? { ssl: {} } : { allowPublicKeyRetrieval: lokal }), port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_BENUTZER || 'root', password: process.env.DB_PASSWORT || '',
  charset: 'utf8mb4', dateStrings: true, decimalNumbers: true
});

export function verbinde(name = NAME, opt = {}) {
  const pool = mysql.createPool({ ...zugang(), database: name, connectionLimit: 10, ...opt });
  // Streng: Zu lange Nummern werden abgelehnt statt still gekürzt.
  pool.pool.on('connection', c => c.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION', SESSION innodb_lock_wait_timeout = 10"));
  return pool;
}

export const spalte = k => k.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
const feldname = k => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
// MariaDB liefert JSON-Spalten als Text, MySQL fertig gelesen.
const json = v => typeof v === 'string' ? JSON.parse(v) : v;
const JSON_SPALTEN = ['leistungsgruppen', 'marker', 'objektadresse', 'rechnungsadresse', 'lieferadresse', 'snapshot', 'plan'];
const FINANZEN = ['kontoinhaber', 'iban', 'bic', 'bank', 'sepaMandatRef', 'sepaMandatDatum', 'sepaArt', 'zahlungsbedingungId', 'kreditlimit', 'debitorKonto', 'leitwegId'];

/** Tabellenzeile → Objekt: zahlungsbedingung_id wird zahlungsbedingungId, NULL wird '' */
function objekt(zeile) {
  return Object.fromEntries(Object.entries(zeile).map(([k, v]) => [feldname(k), JSON_SPALTEN.includes(k) ? json(v) : v ?? '']));
}

const alle = async (c, sql, werte = []) => (await c.execute(sql, werte))[0].map(objekt);
const eine = async (c, tabelle, id) => id ? (await alle(c, `SELECT * FROM ${tabelle} WHERE id = ?`, [id]))[0] : undefined;

/** Beleg mit Positionen. Sperrt ihn bis zum Ende der Transaktion. */
export async function ladeBelegGesperrt(c, id) {
  const [b] = await alle(c, 'SELECT * FROM beleg WHERE id = ? FOR UPDATE', [id]);
  if (!b) return null;
  b.positionen = await alle(c, 'SELECT * FROM position WHERE beleg_id = ? ORDER BY sortierung', [id]);
  return b;
}

/** Alles, was kontext() für diesen Beleg braucht, in derselben Form wie db im Browser */
export async function ladeUmfeld(c, b) {
  const auftrag = await eine(c, 'auftrag', b.auftragId);
  const obj = await eine(c, 'objekt', b.objektId || auftrag?.objektId);
  const kunde = await eine(c, 'kunde', b.kundeId || obj?.kundeId);
  if (kunde) {
    kunde.finanzen = Object.fromEntries(FINANZEN.map(k => [k, kunde[k]]));
    kunde.ansprechpartner = (await alle(c, 'SELECT * FROM ansprechpartner WHERE kunde_id = ? ORDER BY sortierung', [kunde.id])).map(({ kundeId, sortierung, ...a }) => ({ ...a, haupt: !!a.haupt }));
    const [zu] = await c.execute('SELECT z.* FROM ansprechpartner_objekt z JOIN ansprechpartner a ON a.id = z.ansprechpartner_id WHERE a.kunde_id = ? ORDER BY z.objekt_id', [kunde.id]);
    for (const a of kunde.ansprechpartner) a.objektIds = zu.filter(z => z.ansprechpartner_id === a.id).map(z => z.objekt_id);
  }
  return { config: await ladeConfig(c), auftraege: [auftrag].filter(Boolean), objekte: [obj].filter(Boolean), kunden: [kunde].filter(Boolean) };
}

async function ladeConfig(c) {
  const config = { firma: json((await c.execute('SELECT daten FROM firma WHERE id = 1'))[0][0]?.daten ?? '{}') };
  for (const z of (await c.execute('SELECT * FROM cfg_liste ORDER BY liste, sortierung'))[0]) (config[z.liste] ??= []).push({ ...json(z.daten), id: z.schluessel });
  return config;
}
