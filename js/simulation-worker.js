// Erzeugt die Simulation im Hintergrund, damit die Oberfläche bedienbar bleibt.
// Nachrichten: { anteil: 0…1, text } · { fertig: info } · { fehler: text }
import { simuliere } from './simulation.js';
import { speichereSimulation } from './simspeicher.js';

const hole = async n => { const r = await fetch(new URL(`../data/${n}.json`, import.meta.url)); if (!r.ok) throw new Error(`data/${n}.json: ${r.status}`); return r.json(); };
onmessage = async e => {
  try {
    const [config, artikel] = await Promise.all(['config', 'artikel'].map(hole));
    const { db, info } = simuliere({ config, artikel }, { heute: e.data.heute, fortschritt: a => postMessage({ anteil: a * .7, text: 'Rechnungen werden geschrieben …' }) });
    postMessage({ anteil: .7, text: 'Simulation wird gespeichert …' });
    await speichereSimulation(db, info);
    postMessage({ fertig: info });
  } catch (err) {
    postMessage({ fehler: err?.name === 'QuotaExceededError' ? 'Der Browser hat nicht genug freien Speicher (etwa 100 MB nötig).' : String(err?.message || err) });
  }
};
