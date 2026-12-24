// Datenhaltung – heute JSON + localStorage, später MySQL über eine REST-API.
//
// Ablauf: Beim Start werden die Festdaten aus data/*.json geladen. Sobald etwas geändert
// wird, liegt die Sammlung als Kopie im localStorage (Schlüssel "t1:<sammlung>") und hat
// Vorrang. "Daten → Auf Festdaten zurücksetzen" löscht die Kopien wieder.
//
// Für die spätere Datenbank genügt es, einen anderen Adapter zu setzen, der dieselben vier
// Methoden anbietet (laden, speichern). Die Oberfläche spricht nur mit db/put/del/save.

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
  async zuruecksetzen() { SAMMLUNGEN.forEach(n => localStorage.removeItem(PREFIX + n)); }
};

// Platzhalter für später (PHP/Node + MySQL): GET/PUT /api/<sammlung>
export const apiAdapter = base => ({
  async laden(name) { const r = await fetch(`${base}/${name}`); return { daten: await r.json(), lokal: false }; },
  async speichern(name, daten) { await fetch(`${base}/${name}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(daten) }); },
  async zuruecksetzen() {}
});

let adapter = jsonAdapter;
export const db = {};
export const lokal = new Set();

// Listen und Felder, die nach der ersten Fassung dazukamen. Ältere Browserdaten und Importe bekommen sie beim Laden.
export const KONTAKTARTEN = [{ id: 'anruf', name: 'Anruf' }, { id: 'mail', name: 'E-Mail' }, { id: 'besuch', name: 'Besuch' }, { id: 'brief', name: 'Brief' }];
function ergaenze() {
  if (!Array.isArray(db.config.kontaktarten)) db.config.kontaktarten = KONTAKTARTEN.map(k => ({ ...k }));
  for (const o of db.objekte) { o.leistungsgruppen ??= []; o.marker ??= []; o.kontakte ??= []; }
}

export async function init(a = jsonAdapter) {
  adapter = a;
  await Promise.all(SAMMLUNGEN.map(async n => {
    const { daten, lokal: l } = await adapter.laden(n);
    db[n] = daten; if (l) lokal.add(n);
  }));
  ergaenze();
  return db;
}

export async function save(name) { await adapter.speichern(name, db[name]); lokal.add(name); }

export async function put(name, obj) {
  const list = db[name], i = list.findIndex(x => x.id === obj.id);
  obj.geaendert = new Date().toISOString();
  if (i >= 0) list[i] = obj; else list.push(obj);
  await save(name); return obj;
}
export async function del(name, id) {
  db[name] = db[name].filter(x => x.id !== id); await save(name);
}

export async function zuruecksetzen() { await adapter.zuruecksetzen(); lokal.clear(); }

export function exportAlles() { return { app: 'T1', version: db.config?.version || 1, exportiert: new Date().toISOString(), ...Object.fromEntries(SAMMLUNGEN.map(n => [n, db[n]])) }; }
export async function importAlles(o) {
  for (const n of SAMMLUNGEN) if (o[n]) db[n] = o[n];
  ergaenze();
  for (const n of SAMMLUNGEN) if (o[n]) await save(n);
}
