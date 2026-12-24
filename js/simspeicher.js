// Speicher der Simulation: IndexedDB statt localStorage (dort passen nur etwa 5 MB hinein).
// Jede Sammlung liegt in Blöcken zu 500 Datensätzen. Eine Änderung schreibt nur ihren Block neu, und gleiche
// Teile der Snapshots (Firma, Einheiten …) liegen je Block nur einmal im Speicher.
// Der Eintrag "info" kommt zuletzt: Fehlt er, wurde die Erzeugung abgebrochen und die Simulation gilt als nicht vorhanden.
const NAME = 't1-simulation', BLOCK = 500;

const warte = r => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
let offen = null;
const oeffne = () => offen ??= new Promise((ok, nein) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('bloecke');
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); offen = null; }; ok(r.result); };
  r.onerror = () => { offen = null; nein(r.error); };
});
async function schreibe(tun) {
  const t = (await oeffne()).transaction('bloecke', 'readwrite');
  const fertig = new Promise((ok, nein) => { t.oncomplete = ok; t.onabort = t.onerror = () => nein(t.error || new Error('Speichern abgebrochen')); });
  tun(t.objectStore('bloecke')); await fertig;
}
const lies = async schluessel => warte((await oeffne()).transaction('bloecke').objectStore('bloecke').get(schluessel));
const bereich = name => IDBKeyRange.bound(name + '/', name + '/\uffff');
const blockName = (name, i) => `${name}/${String(i).padStart(6, '0')}`;

/** Angaben zur vorhandenen Simulation oder null */
export async function simulationsInfo() { try { return await lies('info') || null; } catch (e) { return null; } }
export async function loescheSimulation() { await schreibe(s => s.clear()); }

const bloecke = {}, wo = {}; // je Sammlung: Blöcke (Verweise auf die Datensätze in db) und id → Blocknummer
function teile(name, daten) {
  bloecke[name] = []; wo[name] = new Map();
  for (let i = 0; i < daten.length; i += BLOCK) bloecke[name].push(daten.slice(i, i + BLOCK));
  bloecke[name].forEach((b, i) => b.forEach(x => wo[name].set(x.id, i)));
}
const schreibeBlock = (name, i) => schreibe(s => s.put(bloecke[name][i], blockName(name, i)));

export const simAdapter = {
  async laden(name) {
    if (name === 'config') return { daten: await lies('config'), lokal: false };
    const b = await warte((await oeffne()).transaction('bloecke').objectStore('bloecke').getAll(bereich(name)));
    bloecke[name] = b; wo[name] = new Map(); b.forEach((l, i) => l.forEach(x => wo[name].set(x.id, i)));
    return { daten: b.flat(), lokal: false };
  },
  /** Ganze Sammlung ersetzen */
  async speichern(name, daten) {
    if (name === 'config') return schreibe(s => s.put(daten, name));
    teile(name, daten);
    await schreibe(s => s.delete(bereich(name)));
    for (let i = 0; i < bloecke[name].length; i++) await schreibeBlock(name, i); // einzeln, damit der Browser nicht alles zugleich kopiert
  },
  async speichernEinen(name, x) {
    const l = bloecke[name]; let i = wo[name].get(x.id);
    if (i !== undefined) l[i][l[i].findIndex(y => y.id === x.id)] = x;
    else { if (!l.length || l[l.length - 1].length >= BLOCK) l.push([]); i = l.length - 1; l[i].push(x); wo[name].set(x.id, i); }
    await schreibeBlock(name, i);
  },
  async loeschen(name, id) {
    const i = wo[name].get(id); if (i === undefined) return;
    bloecke[name][i] = bloecke[name][i].filter(x => x.id !== id); wo[name].delete(id);
    await schreibeBlock(name, i);
  },
  zuruecksetzen: loescheSimulation
};

/** Legt eine frisch erzeugte Simulation ab. Eine frühere wird ersetzt. */
export async function speichereSimulation(db, info, fortschritt = () => {}) {
  await loescheSimulation();
  const namen = Object.keys(db);
  for (const n of namen) { await simAdapter.speichern(n, db[n]); fortschritt((namen.indexOf(n) + 1) / namen.length); }
  await schreibe(s => s.put(info, 'info'));
}
