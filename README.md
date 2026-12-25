# T1 – Auftrags- und Objektverwaltung (Gebäudereinigung)

Nachbau im Stil von Softlink Professional. Läuft ohne Build direkt im Browser (Vanilla JS, ES-Module).
Live: https://bunwichtig.github.io/t1/ · Repo: https://github.com/bunwichtig/t1

## Aufbau

| Pfad | Inhalt |
|---|---|
| `index.html`, `css/app.css` | Oberfläche, Druck-Layout A4 |
| `js/app.js` | Start, Hash-Router (`#/kunden/k1`) |
| `js/aktuell.js` | Prüft beim Start auf eine neue Version und lädt dann einmal neu |
| `js/store.js` | Datenhaltung: JSON + localStorage, Adapter für spätere REST/MySQL-API |
| `js/schema.js` | Felddefinitionen aller Formulare und Konfigurationslisten |
| `js/calc.js` | Rechenkern (Positionen, Steuer, Zahlungsbedingungen) |
| `js/nummern.js` | Nummernkreise mit Platzhaltern und Prüfziffern |
| `js/beleg.js` | Belege anlegen, kopieren, festschreiben (Snapshot) |
| `js/zugferd.js` | ZUGFeRD-XML (EN 16931 / Extended), kommentiert mit BT-Nummern |
| `js/positionen.js`, `js/views.js`, `js/ui.js` | Positionseditor, Seiten, Bausteine |
| `js/plan.js`, `js/plandialog.js` | Monatsplan der Vertragspositionen: Regeln, Termine, Monatsmengen und das Fenster dazu |
| `js/statistik.js` | Statistikfenster der Übersicht mit 17 Auswertungen; neue Aufteilungen in `AUFTEILUNG`, Reihenfolge in `ANSICHTEN` |
| `js/simulation.js`, `js/simulation-worker.js`, `js/simspeicher.js` | Simulation eines großen Betriebs: erzeugen (im Hintergrund) und getrennt in der IndexedDB ablegen |
| `data/*.json` | Festdaten (config, kunden, objekte, artikel, auftraege, belege) |
| `sql/schema.sql`, `sql/schutz.sql` | MySQL/MariaDB-Schema; Trigger, die festgeschriebene Belege und Zähler schützen |
| `server/` | Node.js-Server, vergibt Rechnungsnummern ohne Doppelte; Anleitung in `server/README.md` |
| `tools/` | Seed-Skript, XML-Export, Validator |

## Darstellung
3 Layouts (A Seitenleiste, B Menüband, C Schiene) × 10 Optiken (Glasklar, Kachel, Nachtschicht, Seife, Hanse,
Werkhalle, Klassik-ERP, Minze, Formular, Tiefsee). Umschalter oben rechts, gespeichert im Browser,
per Link: `?layout=b&optik=werkhalle`. Optiken sind reine CSS-Variablenblöcke in `css/app.css`
(`[data-optik="…"]`), Schriften lädt `js/darstellung.js` bei Bedarf nach. Belege und Druck bleiben neutral weiß.

## Datenmodell
Kunde → Objekte → Aufträge → Belege. Ein Objekt trägt Objekt-, Rechnungs- und Lieferanschrift,
Steuerfall und Zahlungsbedingung. Vorrang: Beleg → Auftrag → Objekt → Kunde.

Belege: Angebot, Auftragsbestätigung, Lieferschein (nur Material, ohne Preise), Rechnung, Gutschrift/Korrektur.
Entwurf = editierbar, live verknüpft. Festschreiben = Nummer ziehen + alles einfrieren (`snapshot`), danach unveränderbar.

Verträge (`art: vertrag`): Positionen mit Menge je Einsatz + Intervall. Monatsrechnung = Menge × Einsätze/Monat.
Statt des festen Intervalls kann eine Position einen Monatsplan haben (`position.plan`): alle x Wochen, gerade/ungerade
Kalenderwochen, alle x Monate (z. B. 3. Montag) oder eine feste Anzahl. Regeln gelten ab einem Monat (`stufen`),
Ausnahmen für einzelne Monate stehen in `monate`. Geplante Umsätze rechnen mit derselben Funktion wie die Monatsrechnung.

Kunden haben eine Kundengruppe, Objekte eine Objektgruppe, Artikel eine Artikelgruppe; die Listen stehen in den Einstellungen und gliedern Listen und Statistik.
Objekte tragen Leistungsgruppen (Artikelgruppen der Art Leistung), freie Marker und eine Kontaktliste mit Wiedervorlage.

## Simulation
Unter „Daten“ lässt sich ein großer Betrieb erzeugen: 600 Objekte, 1.300 Aufträge, davon 1.000 Verträge mit Monatsrechnung,
36 Monate zurück (rund 37.000 Belege, etwa 100 MB im Browser). Er liegt getrennt von den eigenen Daten; oben steht dann „Simulation“.
Belege entstehen mit denselben Funktionen wie von Hand. Gleicher Stichtag ergibt denselben Betrieb.
Vereinfacht: Preise bleiben über die drei Jahre gleich, und kein Vertrag beginnt oder endet in dieser Zeit.

## Nummernkreise
`{P}` Präfix · `{F}` Filiale · `{JJJJ}` `{JJ}` `{MM}` `{TT}` · `{KD}` Kundennr. · `{OB}` Objektnr. · `{N:5}` lfd. Nr. ·
`{PZ}` Luhn-Prüfziffer · `{PZA}` alphanumerisches Prüfzeichen (ISO 7064 Mod 37,36). Zähler jährlich oder fortlaufend.
Die Einstellungen warnen bei Schemas, die doppelte Nummern ergeben würden. Mit Datenbank vergibt nur der Server die Nummer (`server/festschreiben.js`), der Browser zeigt sie vorher als voraussichtlich an.

## E-Rechnung (ZUGFeRD)
- Profile: **EN 16931 (Comfort)** und **Extended**, Syntax UN/CEFACT CII.
- Vor dem Export prüft die App die Pflichtangaben und nennt fehlende Felder mit BT-Nummer.
- Steuerfälle: normal (S), § 13b Reverse Charge (AE, VATEX-EU-AE), Kleinunternehmer § 19 (E).
- Skonto steht in BT-20 im deutschen Format `#SKONTO#TAGE=10#PROZENT=2.00#`.
- Extended: weicht die Rechnungsanschrift vom Kunden ab, wird der Kunde Käufer und die Rechnungsanschrift `InvoiceeTradeParty`.
- Geprüft mit den offiziellen XSD- und Schematron-Dateien (ZUGFeRD 2.6 / EN 16931), siehe `tools/validate.py`.
- Noch offen: PDF/A-3 mit eingebetteter XML (Hybrid-PDF).

## Lokal testen
```bash
python3 -m http.server 8000   # im Repo-Ordner, dann http://localhost:8000/
node --test tools/test.js   # Monatsplan, Monatsrechnung, Statistik
node --test tools/test-simulation.js  # Simulation gegenrechnen
cd server && npm install && npm test  # Nummernvergabe unter Last, braucht MySQL/MariaDB
node tools/seed-belege.js  # Demo-Belege neu erzeugen
node tools/xml-test.js     # XML aller Demo-Rechnungen nach tools/out/
```
