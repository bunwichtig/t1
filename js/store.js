// Datenhaltung – heute JSON + localStorage, später MySQL über eine REST-API.
//
// Ablauf: Beim Start werden die Festdaten aus data/*.json geladen. Sobald etwas geändert
// wird, liegt die Sammlung als Kopie im localStorage (Schlüssel "t1:<sammlung>") und hat
// Vorrang. "Daten → Auf Festdaten zurücksetzen" löscht die Kopien wieder.
//
// Daneben gibt es einen zweiten Datenbestand, die Simulation (simulation.js). Sie liegt getrennt in der IndexedDB
// (simspeicher.js); welcher Bestand offen ist, steht in "t1:bestand". Die eigenen Daten bleiben davon unberührt.
//
// Für die spätere Datenbank genügt es, einen anderen Adapter zu setzen, der dieselben
// Methoden anbietet (laden, speichern, zuruecksetzen; wahlweise speichernEinen und loeschen für einzelne
// Datensätze, dazu festschreiben, wenn der Server die Nummern vergibt). Die Oberfläche spricht nur mit db/put/del/save.
import { clone } from './util.js';
import { festschreiben as vergebeLokal } from './beleg.js';
import { simAdapter, simulationsInfo } from './simspeicher.js';

export const SAMMLUNGEN = ['config', 'kunden', 'objekte', 'artikel', 'auftraege', 'belege'];
const PREFIX = 't1:';

export const jsonAdapter = {
  async laden(name) {
    try { const ls = localStorage.getItem(PREFIX + name); if (ls) return { daten: JSON.parse(ls), lokal: true }; } catch (e) { /* privat/gesperrt */ }
    const r = await fetch(`data/${name}.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`data/${name}.json: ${r.status}`);
    return { daten: await r.json(), lokal: false };
  },
  async speichern(name, daten) { localStorage.setItem(PREFIX + name, JSON.stringify(daten)); },
  async zuruecksetzen() { SAMMLUNGEN.forEach(n => localStorage.removeItem(PREFIX + n)); },
  sichern: () => SAMMLUNGEN.map(n => [PREFIX + n, localStorage.getItem(PREFIX + n)]),
  wiederherstellen(alt) { alt.forEach(([k]) => localStorage.removeItem(k)); alt.forEach(([k, v]) => v !== null && localStorage.setItem(k, v)); }
};

// Platzhalter für später (PHP/Node + MySQL): GET/PUT /api/<sammlung>
export const apiAdapter = base => ({
  async laden(name) { const r = await fetch(`${base}/${name}`); return { daten: await r.json(), lokal: false }; },
  async speichern(name, daten) { await fetch(`${base}/${name}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(daten) }); },
  // Nummern vergibt nur der Server (server/festschreiben.js). Eine wiederholte Anfrage liefert dieselbe Nummer.
  async festschreiben(b) {
    const r = await fetch(`${base}/belege/${b.id}/festschreiben`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: b.version }) });
    const a = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(a.fehler || `Server antwortet mit ${r.status}`);
    return a;
  },
  async zuruecksetzen() {}
});

// ---------- Datenbestand: eigene Daten oder Simulation ----------
const BESTAND = PREFIX + 'bestand';
/** Angaben zur geöffneten Simulation, null bei den eigenen Daten */
export let simulation = null;
export function waehleBestand(sim) { if (sim) localStorage.setItem(BESTAND, 'simulation'); else localStorage.removeItem(BESTAND); }
/** Adapter für den gewählten Bestand. Gibt es die Simulation nicht mehr, gelten wieder die eigenen Daten. */
export async function bestandsAdapter() {
  let sim = false; try { sim = localStorage.getItem(BESTAND) === 'simulation'; } catch (e) { /* privat/gesperrt */ }
  simulation = sim ? await simulationsInfo() : null;
  if (sim && !simulation) waehleBestand(false);
  return simulation ? simAdapter : jsonAdapter;
}

let adapter = jsonAdapter;
export const db = {};
export const lokal = new Set();

// Listen und Felder, die nach der ersten Fassung dazukamen. Ältere Browserdaten und Importe bekommen sie beim Laden.
export const KONTAKTARTEN = [{ id: 'anruf', name: 'Anruf' }, { id: 'mail', name: 'E-Mail' }, { id: 'besuch', name: 'Besuch' }, { id: 'brief', name: 'Brief' }];
export const OBJEKTGRUPPEN = [{ id: 'gewerbe', name: 'Büro & Gewerbe' }, { id: 'wohnen', name: 'Wohnen' }, { id: 'bildung', name: 'Bildung & Soziales' }, { id: 'industrie', name: 'Industrie & Logistik' }];
// Erste Zuordnung für Objekte, die noch keine Gruppe kennen; eine bewusst geleerte Gruppe ('') bleibt leer.
const GRUPPE_ZUR_ART = { buero: 'gewerbe', praxis: 'gewerbe', handel: 'gewerbe', hotel: 'gewerbe', glas: 'gewerbe', wohnanlage: 'wohnen', privat: 'wohnen', schule: 'bildung', kita: 'bildung', industrie: 'industrie' };
export function ergaenze(db) {
  if (!Array.isArray(db.config.objektgruppen)) db.config.objektgruppen = OBJEKTGRUPPEN.map(g => ({ ...g }));
  if (!Array.isArray(db.config.kontaktarten)) db.config.kontaktarten = KONTAKTARTEN.map(k => ({ ...k }));
  for (const o of db.objekte) { o.gruppeId ??= GRUPPE_ZUR_ART[o.objektartId] || ''; o.leistungsgruppen ??= []; o.marker ??= []; o.kontakte ??= []; }
}

export async function init(a = jsonAdapter) {
  adapter = a;
  await Promise.all(SAMMLUNGEN.map(async n => {
    const { daten, lokal: l } = await adapter.laden(n);
    db[n] = daten; if (l) lokal.add(n);
  }));
  ergaenze(db);
  return db;
}

export async function save(name) { await adapter.speichern(name, db[name]); lokal.add(name); }

export async function put(name, obj) {
  const list = db[name], i = list.findIndex(x => x.id === obj.id);
  obj.geaendert = new Date().toISOString();
  if (i >= 0) list[i] = obj; else list.push(obj);
  if (adapter.speichernEinen) { await adapter.speichernEinen(name, obj); lokal.add(name); } else await save(name);
  return obj;
}
export async function del(name, id) {
  db[name] = db[name].filter(x => x.id !== id);
  if (adapter.loeschen) { await adapter.loeschen(name, id); lokal.add(name); } else await save(name);
}

/** Schreibt einen Entwurf fest und liefert den fertigen Beleg. Schlägt es fehl, bleiben Entwurf und Zähler, wie sie waren. */
export async function schreibeFest(entwurf) {
  const b = clone(entwurf), i = db.belege.findIndex(x => x.id === b.id), alt = db.belege[i];
  if (adapter.festschreiben) {
    await put('belege', b);
    const { nr, gebucht, snapshot, version } = await adapter.festschreiben(b);
    return db.belege[db.belege.findIndex(x => x.id === b.id)] = { ...b, nr, gebucht, snapshot, version, status: 'gebucht' };
  }
  const zaehler = db.config.zaehler;
  try {
    vergebeLokal(db, b);
    if (db.belege.some(x => x.nr === b.nr && x.id !== b.id)) throw new Error(`Die Nummer ${b.nr} gibt es schon. Bitte Nummernschema in den Einstellungen prüfen.`);
    await save('config');
    return await put('belege', b);
  } catch (e) {
    db.config.zaehler = zaehler;
    if (i >= 0) db.belege[i] = alt; else db.belege = db.belege.filter(x => x.id !== b.id);
    await save('config').catch(() => {});
    throw e;
  }
}

export async function zuruecksetzen() { await adapter.zuruecksetzen(); lokal.clear(); }

/** Export als Textstücke: Die Simulation ist zu groß für eine einzige Zeichenkette. */
export function exportAlles() {
  const kopf = { app: 'T1', version: db.config?.version || 1, exportiert: new Date().toISOString() };
  if (!simulation) return [JSON.stringify({ ...kopf, ...Object.fromEntries(SAMMLUNGEN.map(n => [n, db[n]])) }, null, 1)];
  return [JSON.stringify({ ...kopf, simulation: true }).slice(0, -1), ...SAMMLUNGEN.flatMap(n => [`,\n"${n}":`, ...exportSammlung(n)]), '}'];
}
export function exportSammlung(n) {
  if (!simulation || !Array.isArray(db[n])) return [JSON.stringify(db[n], null, 1)];
  return ['[', ...db[n].map((x, i) => (i ? ',\n' : '\n') + JSON.stringify(x)), '\n]'];
}
/** Import ganz oder gar nicht: Passt etwas nicht in den Speicher, bleibt der bisherige Stand erhalten. */
export async function importAlles(o) {
  const alt = { ...db }, altLokal = [...lokal], sicherung = adapter.sichern?.();
  try {
    for (const n of SAMMLUNGEN) if (o[n]) db[n] = o[n];
    ergaenze(db);
    for (const n of SAMMLUNGEN) if (o[n]) await save(n);
  } catch (e) {
    if (!sicherung) throw e;
    Object.assign(db, alt); lokal.clear(); altLokal.forEach(n => lokal.add(n)); adapter.wiederherstellen(sicherung);
    throw e.name === 'QuotaExceededError' ? new Error('Die Datei ist zu groß für den Speicher deiner eigenen Daten. Es wurde nichts geändert.') : e;
  }
}
