// Gegenprobe für die Nummernvergabe, läuft gegen eine echte MySQL/MariaDB (Zugang wie in .env): npm test
// Legt dafür eine eigene Datenbank „<DB_NAME>_test“ an und löscht sie am Ende wieder.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { NAME, verbinde } from './datenbank.js';
import { einrichten, demodaten } from './einrichten.js';
import { schreibeFest } from './festschreiben.js';
import { erstelleServer } from './server.js';
import { ausAuftrag, festschreiben } from '../js/beleg.js';
import { apiAdapter } from '../js/store.js';

const DB = NAME + '_test', ANZAHL = 300;
const db = demodaten(), vertraege = db.auftraege.filter(a => a.art === 'vertrag');
const entwurf = (id, art = 'RE', datum = '2026-12-24') => ({ ...ausAuftrag(db, vertraege[id.length % vertraege.length], art, { monat: '2026-12', datum }), id });
const neue = Array.from({ length: ANZAHL }, (_, i) => entwurf('x' + i));
const einzeln = ['doppel', 'gleich', 'alt', 'fehler', 'leer', 'schutz', 'http', 'nochmal'].map(id => entwurf(id));
einzeln.find(b => b.id === 'leer').positionen = [];
db.belege.push(...neue, ...einzeln, ...Array.from({ length: 40 }, (_, i) => entwurf('j' + i, 'RE', '2027-01-04')));

let pool, zweiter;
const eins = async (sql, w) => (await pool.query(sql, w))[0][0];
const stand = async k => (await eins('SELECT stand FROM zaehler WHERE schluessel = ?', [k]))?.stand ?? 0;
before(async () => {
  const c = verbinde(null); await c.query(`DROP DATABASE IF EXISTS \`${DB}\``); await c.end();
  await einrichten(DB, structuredClone(db));
  pool = verbinde(DB, { connectionLimit: 25 }); zweiter = verbinde(DB, { connectionLimit: 25 });
});
after(async () => { await pool?.query(`DROP DATABASE \`${DB}\``); await pool?.end(); await zweiter?.end(); });

test(`${ANZAHL} Rechnungen gleichzeitig: keine Nummer doppelt, keine Lücke`, async () => {
  const start = await stand('RE|2026');
  // Jede Rechnung doppelt angefragt, über zwei getrennte Verbindungsgruppen
  const erg = await Promise.all(neue.flatMap(b => [schreibeFest(pool, b.id, 1), schreibeFest(zweiter, b.id, 1)]));
  assert.equal(new Set(erg.map(e => e.nr)).size, ANZAHL);
  assert.equal(erg.filter(e => !e.schonFest).length, ANZAHL);
  assert.deepEqual([...new Set(erg.map(e => Number(e.nr.split('-')[2].slice(0, 5))))].sort((a, b) => a - b), neue.map((_, i) => start + 1 + i));
  assert.equal(await stand('RE|2026'), start + ANZAHL);
});

test('Neues Jahr: Zähler entsteht unter Last genau einmal und beginnt bei 1', async () => {
  const erg = await Promise.all(Array.from({ length: 40 }, (_, i) => schreibeFest(i % 2 ? pool : zweiter, 'j' + i, 1)));
  assert.deepEqual(erg.map(e => Number(e.nr.split('-')[2].slice(0, 5))).sort((a, b) => a - b), erg.map((_, i) => i + 1));
});

test('Doppelklick: 20 Anfragen für denselben Entwurf, eine Nummer', async () => {
  const start = await stand('RE|2026');
  const erg = await Promise.all(Array.from({ length: 20 }, () => schreibeFest(pool, 'doppel', 1)));
  assert.equal(new Set(erg.map(e => e.nr)).size, 1);
  assert.equal(await stand('RE|2026'), start + 1);
});

test('Server und Browser liefern dieselbe Nummer und denselben Inhalt', async () => {
  const b = structuredClone(einzeln.find(x => x.id === 'gleich')), hier = structuredClone(db);
  hier.config.zaehler = { 'RE|2026': await stand('RE|2026') };
  const e = await schreibeFest(pool, 'gleich', 1);
  festschreiben(hier, b);
  assert.equal(e.nr, b.nr);
  assert.deepEqual(e.snapshot, JSON.parse(JSON.stringify(b.snapshot)));
  const z = await eins('SELECT netto, steuer, brutto FROM beleg WHERE id = ?', ['gleich']);
  assert.deepEqual(z, { netto: b.snapshot.summen.netto, steuer: b.snapshot.summen.steuer, brutto: b.snapshot.summen.brutto });
  assert.deepEqual((await schreibeFest(pool, 'gleich', 1)).snapshot, e.snapshot);
});

test('Abgelehnt ohne Nummer: veralteter Entwurf, leerer Entwurf, unbekannter Beleg', async () => {
  const start = await stand('RE|2026');
  await pool.query("UPDATE beleg SET version = 2 WHERE id = 'alt'");
  await assert.rejects(schreibeFest(pool, 'alt', 1), { status: 409 });
  await assert.rejects(schreibeFest(pool, 'leer', 1), { status: 422 });
  await assert.rejects(schreibeFest(pool, 'gibtsnicht', 1), { status: 404 });
  assert.equal(await stand('RE|2026'), start);
});

test('Fehler nach dem Zählen: Zähler geht zurück, es entsteht keine Lücke', async () => {
  const start = await stand('RE|2026'), schema = s => pool.query("UPDATE cfg_liste SET daten = JSON_SET(daten, '$.schema', ?) WHERE liste = 'belegarten' AND schluessel = 'RE'", [s]);
  const { nr } = await eins("SELECT nr FROM beleg WHERE id = 'doppel'");
  try {
    await schema(nr); // Schema ohne {N}: ergibt eine schon vergebene Nummer
    await assert.rejects(schreibeFest(pool, 'fehler', 1), { status: 409 });
    await schema('X'.repeat(41)); // länger als die Spalte: ablehnen statt kürzen
    await assert.rejects(schreibeFest(pool, 'fehler', 1), { code: 'ER_DATA_TOO_LONG' });
  } finally { await schema('{P}{F}-{JJ}{MM}-{N:5}{PZA}'); }
  assert.equal(await stand('RE|2026'), start);
  assert.equal((await eins("SELECT status FROM beleg WHERE id = 'fehler'")).status, 'entwurf');
  assert.equal(Number((await schreibeFest(pool, 'fehler', 1)).nr.split('-')[2].slice(0, 5)), start + 1);
});

// Trigger · CHECK in MySQL · CHECK in MariaDB
const ABGELEHNT = [1644, 3819, 4025];
test('Datenbank schützt festgeschriebene Belege und Zähler', async () => {
  const { nr } = await schreibeFest(pool, 'schutz', 1);
  for (const sql of [
    "UPDATE beleg SET nr = 'RE-1' WHERE id = 'schutz'", "UPDATE beleg SET titel = 'x' WHERE id = 'schutz'", "UPDATE beleg SET snapshot = '{}' WHERE id = 'schutz'",
    "UPDATE beleg SET status = 'entwurf', nr = NULL WHERE id = 'schutz'", "DELETE FROM beleg WHERE id = 'schutz'",
    "UPDATE position SET preis = 1 WHERE beleg_id = 'schutz'", "DELETE FROM position WHERE beleg_id = 'schutz'",
    "INSERT INTO `position` (id, beleg_id, sortierung, typ) VALUES ('neu', 'schutz', 99, 'text')", "UPDATE position SET beleg_id = 'schutz' WHERE beleg_id = 'alt'",
    "UPDATE zaehler SET stand = 1 WHERE schluessel = 'RE|2026'", "DELETE FROM zaehler",
    "UPDATE beleg SET nr = 'RE-1' WHERE id = 'leer'", "UPDATE beleg SET status = 'gebucht' WHERE id = 'leer'"
  ]) await assert.rejects(pool.query(sql), e => ABGELEHNT.includes(e.errno) || assert.fail(`${sql}: ${e.message}`));
  await assert.rejects(pool.query("INSERT INTO beleg (id, art, nr, status, datum) VALUES ('kopie', 'RE', ?, 'gebucht', '2026-12-24')", [nr]), { code: 'ER_DUP_ENTRY' });
  await pool.query("UPDATE beleg SET bezahlt = '2026-12-30' WHERE id = 'schutz'");
  await pool.query("UPDATE beleg SET status = 'storniert' WHERE id = 'schutz'");
  await assert.rejects(pool.query("UPDATE beleg SET status = 'gebucht' WHERE id = 'schutz'"));
  await pool.query("DELETE FROM beleg WHERE id = 'leer'"); // Entwürfe dürfen weg
});

test('Über HTTP mit dem Adapter aus js/store.js', async () => {
  let drin = false;
  const s = erstelleServer(pool, () => drin); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}/api`, api = apiAdapter(base), b = { id: 'http', version: 1 };
  try {
    await assert.rejects(api.festschreiben(b), /anmelden/);
    drin = true;
    const e = await api.festschreiben(b);
    assert.match(e.nr, /^RE/); assert.equal((await api.festschreiben(b)).nr, e.nr);
    assert.equal((await fetch(`${base}/belege/nochmal/festschreiben`, { method: 'POST', body: 'version=1' })).status, 415);
    assert.equal((await fetch(`${base}/belege/nochmal/festschreiben`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x' })).status, 400);
    assert.equal((await fetch(`${base}/belege/nochmal/festschreiben`)).status, 405);
  } finally { s.close(); s.closeAllConnections(); }
});
