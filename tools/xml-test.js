// Schreibt die ZUGFeRD-XML aller Demo-Rechnungen nach tools/out/ – node tools/xml-test.js
import fs from 'node:fs';
import { erzeugeXML } from '../js/zugferd.js';
const L = n => JSON.parse(fs.readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const db = { belege: L('belege') };
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
for (const b of db.belege.filter(b => b.art === 'RE' && b.snapshot)) for (const prof of ['en16931', 'extended']) {
  const r = erzeugeXML(b, b.snapshot, prof, db);
  fs.writeFileSync(new URL(`./out/${b.nr}-${prof}.xml`, import.meta.url), r.xml);
  console.log(b.nr, prof, 'Fehler:', r.fehler.length, r.fehler.join(' | '), '| Hinweise:', r.hinweise.length);
}
