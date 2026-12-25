// Festschreiben auf dem Server: Nummer ziehen und Beleg einfrieren, beides in EINER Transaktion.
//
//  1. Beleg sperren. Ist er schon festgeschrieben (Doppelklick, zweites Fenster, wiederholte Anfrage),
//     kommt die vorhandene Nummer zurück; der Zähler bleibt unberührt.
//  2. Zähler um eins erhöhen. Die Datenbank sperrt die Zeile bis zum COMMIT, gleichzeitige Anfragen warten hier.
//  3. Nummer und Inhalt speichern. Der UNIQUE-Index auf beleg.nr lehnt jede doppelte Nummer ab.
// Geht etwas schief, nimmt ROLLBACK auch den Zähler zurück: keine doppelte Nummer und keine Lücke.
//
// Inhalt, Summen und Nummer entstehen aus den Daten der Datenbank mit demselben Code wie im Browser (js/beleg.js).
// Der Browser schickt nur, welchen Entwurf in welchem Stand er meint.
import { festschreiben as vergib } from '../js/beleg.js';
import { zaehlerKey } from '../js/nummern.js';
import { ladeBelegGesperrt, ladeUmfeld } from './datenbank.js';

/** Fachlicher Fehler: status ist der HTTP-Status, der Text ist für die Oberfläche gedacht. */
export class BelegFehler extends Error { constructor(status, text) { super(text); this.status = status; } }

const VERSUCHE = 5;
const warte = ms => new Promise(r => setTimeout(r, ms));

/** @returns {{id, nr, gebucht, snapshot, version, schonFest}} */
export async function schreibeFest(pool, id, version) {
  for (let versuch = 1; ; versuch++) {
    const c = await pool.getConnection();
    let defekt = false;
    try {
      // READ COMMITTED: Nach dem Warten auf eine Sperre zählt der neueste Stand.
      await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await c.beginTransaction();
      const ergebnis = await inTransaktion(c, id, version);
      await c.commit();
      return ergebnis;
    } catch (e) {
      await c.rollback().catch(() => { defekt = true; });
      if (e.code === 'ER_DUP_ENTRY') throw new BelegFehler(409, 'Diese Nummer ist schon vergeben. Bitte Nummernschema und Zählerstand in den Einstellungen prüfen.');
      // Alles ist zurückgenommen, also gefahrlos wiederholen.
      if (!['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code) || versuch >= VERSUCHE) throw e;
    } finally {
      if (defekt) c.destroy(); else c.release();
    }
    await warte(versuch * (5 + Math.random() * 45));
  }
}

async function inTransaktion(c, id, version) {
  const b = await ladeBelegGesperrt(c, id);
  if (!b) throw new BelegFehler(404, 'Beleg nicht gefunden.');
  if (b.status !== 'entwurf') return { id, nr: b.nr, gebucht: iso(b.gebucht), snapshot: b.snapshot, version: b.version, schonFest: true };
  if (b.version !== version) throw new BelegFehler(409, 'Der Entwurf wurde inzwischen geändert. Bitte neu laden und prüfen.');
  if (!b.positionen.some(p => p.typ === 'artikel')) throw new BelegFehler(422, 'Keine Positionen.');

  const db = await ladeUmfeld(c, b);
  const art = db.config.belegarten?.find(a => a.id === b.art);
  if (!art) throw new BelegFehler(422, 'Belegart nicht gefunden.');

  // Ab hier ist der Zähler gesperrt, deshalb steht der Schritt so spät wie möglich.
  const schluessel = zaehlerKey(art, b.datum);
  await c.execute('INSERT INTO zaehler (schluessel, stand) VALUES (?, 1) ON DUPLICATE KEY UPDATE stand = stand + 1', [schluessel]);
  const [[{ stand }]] = await c.execute('SELECT stand FROM zaehler WHERE schluessel = ? FOR UPDATE', [schluessel]);
  db.config.zaehler = { [schluessel]: stand - 1 };
  vergib(db, b);

  const { netto, steuer, brutto } = b.snapshot.summen, zeit = b.gebucht.slice(0, 19).replace('T', ' ');
  await c.execute("UPDATE beleg SET nr = ?, status = 'gebucht', gebucht = ?, geaendert = ?, version = version + 1, snapshot = ?, netto = ?, steuer = ?, brutto = ? WHERE id = ?",
    [b.nr, zeit, zeit, JSON.stringify(b.snapshot), netto, steuer, brutto, id]);
  return { id, nr: b.nr, gebucht: iso(zeit), snapshot: b.snapshot, version: version + 1, schonFest: false };
}

const iso = zeit => zeit ? zeit.replace(' ', 'T') + '.000Z' : ''; // gespeichert wird UTC
