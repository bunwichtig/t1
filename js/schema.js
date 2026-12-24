// Feld-Definitionen für die generischen Formulare und Listen.
// t: text | num | money | pct | date | select | textarea | check | email | tel
// w: Breite im 4-Spalten-Raster, opts: "cfg:<liste>" | [[wert, text]] | (db) => [[wert, text]]
import { kundenName } from './beleg.js';

const adresse = (p, titel, mitSchalter) => ({
  titel, felder: [
    ...(mitSchalter ? [{ k: p + '.abweichend', l: 'Abweichende Anschrift verwenden', t: 'check', w: 4 }] : []),
    { k: p + '.name', l: 'Name', w: 2 }, { k: p + '.zusatz', l: 'Zusatz', w: 2 },
    { k: p + '.strasse', l: 'Straße', w: 2 }, { k: p + '.plz', l: 'PLZ', w: 1 }, { k: p + '.ort', l: 'Ort', w: 1 },
    { k: p + '.land', l: 'Land (ISO)', w: 1 }
  ]
});

export const KUNDE = [
  { titel: 'Stammdaten', felder: [
    { k: 'nr', l: 'Kundennr.', w: 1, req: true }, { k: 'typ', l: 'Typ', t: 'select', opts: [['firma', 'Firma'], ['privat', 'Privat']], w: 1 },
    { k: 'status', l: 'Status', t: 'select', opts: [['aktiv', 'aktiv'], ['gesperrt', 'gesperrt']], w: 1 },
    { k: 'gruppeId', l: 'Kundengruppe', t: 'select', opts: 'cfg:kundengruppen', w: 1 },
    { k: 'anredeId', l: 'Anrede', t: 'select', opts: 'cfg:anreden', w: 1 }, { k: 'firma', l: 'Firma', w: 3 },
    { k: 'vorname', l: 'Vorname', w: 2 }, { k: 'nachname', l: 'Nachname', w: 2 }, { k: 'zusatz', l: 'Namenszusatz / Abteilung', w: 4 }
  ] },
  { titel: 'Anschrift & Kontakt', felder: [
    { k: 'strasse', l: 'Straße', w: 2 }, { k: 'plz', l: 'PLZ', w: 1 }, { k: 'ort', l: 'Ort', w: 1 }, { k: 'land', l: 'Land (ISO)', w: 1 },
    { k: 'telefon', l: 'Telefon', t: 'tel', w: 1 }, { k: 'email', l: 'E-Mail (auch für E-Rechnung)', t: 'email', w: 2 }, { k: 'web', l: 'Web', w: 2 }
  ] },
  { titel: 'Steuer & Konditionen', felder: [
    { k: 'ustId', l: 'USt-IdNr.', w: 1, ph: 'DE…' }, { k: 'steuernr', l: 'Steuernummer', w: 1 },
    { k: 'preislisteId', l: 'Preisliste', t: 'select', opts: 'cfg:preislisten', w: 1 }, { k: 'rabatt', l: 'Kundenrabatt %', t: 'pct', w: 1 }
  ] },
  { titel: 'Finanzdaten', felder: [
    { k: 'finanzen.kontoinhaber', l: 'Kontoinhaber', w: 2 }, { k: 'finanzen.bank', l: 'Bank', w: 2 },
    { k: 'finanzen.iban', l: 'IBAN', w: 2 }, { k: 'finanzen.bic', l: 'BIC', w: 1 }, { k: 'finanzen.debitorKonto', l: 'Debitorenkonto (DATEV)', w: 1 },
    { k: 'finanzen.sepaMandatRef', l: 'SEPA-Mandatsreferenz', w: 2 }, { k: 'finanzen.sepaMandatDatum', l: 'Mandat vom', t: 'date', w: 1 },
    { k: 'finanzen.sepaArt', l: 'Mandatsart', t: 'select', opts: [['', '–'], ['CORE', 'Basis (CORE)'], ['B2B', 'Firmen (B2B)']], w: 1 },
    { k: 'finanzen.zahlungsbedingungId', l: 'Zahlungsbedingung', t: 'select', opts: 'cfg:zahlungsbedingungen', w: 2 },
    { k: 'finanzen.kreditlimit', l: 'Kreditlimit €', t: 'money', w: 1 }, { k: 'finanzen.leitwegId', l: 'Leitweg-ID (öffentl. AG)', w: 1 }
  ] },
  { titel: 'Notizen', felder: [{ k: 'notizen', l: 'Notizen', t: 'textarea', w: 4 }] }
];

export const ANSPRECHPARTNER = [
  { k: 'haupt', l: 'Hauptansprechpartner', t: 'check', w: 4 },
  { k: 'anredeId', l: 'Anrede', t: 'select', opts: 'cfg:anreden', w: 1 }, { k: 'vorname', l: 'Vorname', w: 1 }, { k: 'nachname', l: 'Nachname', w: 2 },
  { k: 'funktionId', l: 'Funktion', t: 'select', opts: 'cfg:funktionen', w: 1 }, { k: 'abteilung', l: 'Abteilung', w: 1 }, { k: 'geburtstag', l: 'Geburtstag', t: 'date', w: 1 },
  { k: 'telefon', l: 'Telefon', t: 'tel', w: 1 }, { k: 'mobil', l: 'Mobil', t: 'tel', w: 1 }, { k: 'email', l: 'E-Mail', t: 'email', w: 3 }
];

export const OBJEKT = [
  { titel: 'Objekt', felder: [
    { k: 'nr', l: 'Objektnr.', w: 1, req: true },
    { k: 'kundeId', l: 'Kunde', t: 'select', opts: db => db.kunden.map(k => [k.id, `${k.nr} · ${kundenName(k)}`]), w: 3 },
    { k: 'bezeichnung', l: 'Bezeichnung', w: 4, req: true },
    { k: 'gruppeId', l: 'Objektgruppe', t: 'select', opts: 'cfg:objektgruppen', leer: true, w: 1 }, { k: 'objektartId', l: 'Objektart', t: 'select', opts: 'cfg:objektarten', w: 1 }, { k: 'filialeId', l: 'Filiale / Mandant', t: 'select', opts: 'cfg:filialen', w: 1 },
    { k: 'status', l: 'Status', t: 'select', opts: [['aktiv', 'aktiv'], ['ruhend', 'ruhend'], ['beendet', 'beendet']], w: 1 }, { k: 'flaeche', l: 'Fläche m²', t: 'num', w: 1 },
    { k: 'steuerfallId', l: 'Steuerfall', t: 'select', opts: 'cfg:steuerfaelle', w: 3 },
    { k: 'zahlungsbedingungId', l: 'Zahlungsbedingung (leer = vom Kunden)', t: 'select', opts: 'cfg:zahlungsbedingungen', leer: true, w: 2 },
    { k: 'zugang', l: 'Zugang / Schlüssel', w: 2 }, { k: 'notizen', l: 'Notizen', t: 'textarea', w: 4 }
  ] },
  adresse('objektadresse', 'Objektanschrift (Leistungsort)'),
  adresse('rechnungsadresse', 'Rechnungsanschrift', true),
  adresse('lieferadresse', 'Lieferanschrift', true)
];

export const ARTIKEL = [
  { titel: 'Artikel', felder: [
    { k: 'nr', l: 'Artikelnr.', w: 1, req: true }, { k: 'artId', l: 'Art', t: 'select', opts: 'cfg:artikelarten', w: 1 },
    { k: 'gruppeId', l: 'Artikelgruppe', t: 'select', opts: 'cfg:artikelgruppen', w: 1 }, { k: 'aktiv', l: 'aktiv', t: 'check', w: 1 },
    { k: 'bezeichnung', l: 'Bezeichnung', w: 4, req: true }, { k: 'langtext', l: 'Langtext', t: 'textarea', w: 4 }
  ] },
  { titel: 'Preise & Steuer', felder: [
    { k: 'einheitId', l: 'Einheit', t: 'select', opts: 'cfg:einheiten', w: 1 }, { k: 'ek', l: 'EK netto €', t: 'money', w: 1 },
    { k: 'vk', l: 'VK netto €', t: 'money', w: 1 }, { k: 'mwstId', l: 'MwSt.', t: 'select', opts: 'cfg:mwst', w: 1 },
    { k: 'minuten', l: 'Zeitwert Minuten je Einheit', t: 'num', w: 2 }
  ] },
  { titel: 'Einkauf & Lager', felder: [
    { k: 'lieferant', l: 'Lieferant', w: 2 }, { k: 'lieferantArtNr', l: 'Lieferanten-Art.-Nr.', w: 1 }, { k: 'ean', l: 'EAN/GTIN', w: 1 },
    { k: 'bestand', l: 'Lagerbestand', t: 'num', w: 1 }
  ] }
];

export const AUFTRAG = [
  { titel: 'Auftrag', felder: [
    { k: 'nr', l: 'Auftragsnr.', w: 1 },
    { k: 'objektId', l: 'Objekt', t: 'select', opts: db => db.objekte.map(o => [o.id, `${o.nr} · ${o.bezeichnung}`]), w: 3 },
    { k: 'titel', l: 'Titel', w: 4 },
    { k: 'art', l: 'Art', t: 'select', opts: [['einzel', 'Einzelauftrag'], ['vertrag', 'Vertrag (wiederkehrend, Monatsrechnung)']], w: 2 },
    { k: 'statusId', l: 'Status', t: 'select', opts: 'cfg:auftragsstatus', w: 2 }
  ] },
  { titel: 'Termine', felder: [
    { k: 'datum', l: 'Auftragsdatum', t: 'date', w: 1 }, { k: 'von', l: 'Ausführung / Vertrag ab', t: 'date', w: 1 }, { k: 'bis', l: 'bis', t: 'date', w: 1 }
  ] },
  { titel: 'Konditionen', felder: [
    { k: 'bestellnr', l: 'Bestellnr. des Kunden', w: 2 },
    { k: 'steuerfallId', l: 'Steuerfall (leer = vom Objekt)', t: 'select', opts: 'cfg:steuerfaelle', leer: true, w: 2 },
    { k: 'zahlungsbedingungId', l: 'Zahlungsbedingung (leer = Objekt/Kunde)', t: 'select', opts: 'cfg:zahlungsbedingungen', leer: true, w: 2 }
  ] },
  { titel: 'Notiz', felder: [{ k: 'notiz', l: 'Interne Notiz', t: 'textarea', w: 4 }] }
];

export const BELEG_KOPF = [
  { titel: 'Beleg', felder: [
    { k: 'datum', l: 'Belegdatum', t: 'date', w: 1 }, { k: 'titel', l: 'Betreff', w: 3 },
    { k: 'leistungVon', l: 'Leistung von', t: 'date', w: 1 }, { k: 'leistungBis', l: 'Leistung bis', t: 'date', w: 1 }, { k: 'bestellnr', l: 'Bestellnr. / Referenz', w: 2 },
    { k: 'steuerfallId', l: 'Steuerfall (leer = Auftrag/Objekt)', t: 'select', opts: 'cfg:steuerfaelle', leer: true, w: 2 },
    { k: 'zahlungsbedingungId', l: 'Zahlungsbedingung (leer = automatisch)', t: 'select', opts: 'cfg:zahlungsbedingungen', leer: true, w: 2 },
    { k: 'kopftext', l: 'Kopftext', t: 'textarea', w: 4 }, { k: 'fusstext', l: 'Fußtext', t: 'textarea', w: 4 }
  ] }
];

export const FIRMA = [
  { titel: 'Eigene Firma (Absender, Pflicht für E-Rechnung)', felder: [
    { k: 'name', l: 'Firmenname', w: 2 }, { k: 'zusatz', l: 'Zusatz', w: 2 },
    { k: 'strasse', l: 'Straße', w: 2 }, { k: 'plz', l: 'PLZ', w: 1 }, { k: 'ort', l: 'Ort', w: 1 }, { k: 'land', l: 'Land (ISO)', w: 1 },
    { k: 'telefon', l: 'Telefon', w: 1 }, { k: 'email', l: 'E-Mail', w: 1 }, { k: 'web', l: 'Web', w: 1 },
    { k: 'ustId', l: 'USt-IdNr.', w: 1 }, { k: 'steuernr', l: 'Steuernummer', w: 1 }, { k: 'registergericht', l: 'Registergericht', w: 1 }, { k: 'hrb', l: 'HRB', w: 1 },
    { k: 'geschaeftsfuehrer', l: 'Geschäftsführung', w: 2 }, { k: 'standardFilialeId', l: 'Standard-Filiale', t: 'select', opts: 'cfg:filialen', w: 2 },
    { k: 'bank', l: 'Bank', w: 2 }, { k: 'iban', l: 'IBAN', w: 1 }, { k: 'bic', l: 'BIC', w: 1 },
    { k: 'glaeubigerId', l: 'Gläubiger-ID (SEPA)', w: 2 }, { k: 'kleinunternehmer', l: 'Kleinunternehmer nach § 19 UStG', t: 'check', w: 2 }
  ] }
];

// Gruppen der Einstellungen (linke Unternavigation)
export const CFG_GRUPPEN = [
  ['Firma', [['firma', 'Firmendaten'], ['filialen', 'Filialen / Mandanten']]],
  ['Belege & Zahlung', [['belegarten', 'Belegarten & Nummern'], ['zahlungsbedingungen', 'Zahlungsbedingungen'], ['zahlarten', 'Zahlarten']]],
  ['Steuern', [['mwst', 'MwSt.-Sätze'], ['steuerfaelle', 'Steuerfälle']]],
  ['Artikel', [['artikelarten', 'Artikelarten'], ['artikelgruppen', 'Artikel- & Leistungsgruppen'], ['einheiten', 'Einheiten']]],
  ['Kunden & Objekte', [['kundengruppen', 'Kundengruppen'], ['preislisten', 'Preislisten'], ['anreden', 'Anreden'], ['funktionen', 'Funktionen'], ['objektgruppen', 'Objektgruppen'], ['objektarten', 'Objektarten'], ['kontaktarten', 'Kontaktarten']]],
  ['Aufträge & Verträge', [['auftragsstatus', 'Auftragsstatus'], ['intervalle', 'Intervalle']]]
];

// Konfigurierbare Listen (Einstellungen). Spalte "id" ist der interne Schlüssel.
export const CFG_LISTEN = {
  zahlungsbedingungen: { titel: 'Zahlungsbedingungen', info: 'Platzhalter im Text: {FAELLIG} {TAGE} {BETRAG} {SKONTO1} {SKONTO1_DATUM} {SKONTO1_BETRAG} {SKONTO2} {SKONTO2_DATUM} {SKONTO2_BETRAG} {IBAN} {MANDAT}',
    spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'tage', l: 'Ziel Tage', t: 'num' }, { k: 'skonto1Proz', l: 'Skonto 1 %', t: 'num' }, { k: 'skonto1Tage', l: 'Tage', t: 'num' },
      { k: 'skonto2Proz', l: 'Skonto 2 %', t: 'num' }, { k: 'skonto2Tage', l: 'Tage', t: 'num' }, { k: 'zahlartId', l: 'Zahlart', t: 'select', opts: 'cfg:zahlarten' }, { k: 'text', l: 'Drucktext', t: 'textarea' }] },
  zahlarten: { titel: 'Zahlarten', info: 'UNTDID 4461: 58 = SEPA-Überweisung, 59 = SEPA-Lastschrift, 10 = bar, 30 = Überweisung (nicht SEPA)', spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'untdid', l: 'Code (UNTDID 4461)' }] },
  belegarten: { titel: 'Belegarten & Nummernkreise', info: 'Schema-Platzhalter: {P} Präfix · {F} Filiale · {JJJJ} {JJ} {MM} {TT} · {KD} Kundennr. · {OB} Objektnr. · {N:5} laufende Nr. · {PZ} Prüfziffer (Luhn) · {PZA} Prüfzeichen A–Z/0–9 (ISO 7064 Mod 37,36)',
    spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'praefix', l: 'Präfix' }, { k: 'schema', l: 'Nummernschema' }, { k: 'reset', l: 'Zähler', t: 'select', opts: [['jahr', 'jährlich neu'], ['nie', 'fortlaufend']] },
      { k: 'mitPreisen', l: 'Preise', t: 'check' }, { k: 'nurMaterial', l: 'nur Material', t: 'check' }, { k: 'mitOptionen', l: 'Alternativ/Bedarf', t: 'check' }, { k: 'untdid', l: 'E-Rechnung Typ (380/384)' },
      { k: 'kopftext', l: 'Kopftext', t: 'textarea' }, { k: 'fusstext', l: 'Fußtext', t: 'textarea' }] },
  artikelgruppen: { titel: 'Artikel- & Leistungsgruppen', info: 'Gruppen mit der Standard-Art „Leistung“ stehen am Objekt als Leistungsgruppe zur Auswahl. Alle anderen Gruppen erscheinen in der Statistik unter Materialgruppen.', spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'artId', l: 'Standard-Art', t: 'select', opts: 'cfg:artikelarten' }] },
  artikelarten: { titel: 'Artikelarten', info: '„material“ steuert den Lieferschein (nur Material).', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  einheiten: { titel: 'Einheiten', info: 'UN/ECE-Code (Rec. 20/21) ist Pflicht für die E-Rechnung: HUR Stunde, H87 Stück, C62 Einheit, MTK m², LS Pauschale, MON Monat, LTR Liter, XCT Karton.',
    spalten: [{ k: 'name', l: 'Anzeige' }, { k: 'unece', l: 'UN/ECE-Code' }] },
  mwst: { titel: 'Mehrwertsteuersätze', spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'satz', l: 'Satz %', t: 'num' }] },
  steuerfaelle: { titel: 'Steuerfälle', info: 'Kategorie nach UNCL 5305: S normal, AE Reverse Charge, E steuerbefreit, Z Nullsatz. Der Hinweis wird auf Beleg und in die XML gedruckt.',
    spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'kategorie', l: 'Kategorie' }, { k: 'hinweis', l: 'Hinweistext', t: 'textarea' }] },
  objektgruppen: { titel: 'Objektgruppen', info: 'Eigene Einteilung deiner Objekte, zum Beispiel nach Bereich oder Tour. Danach lassen sich Objektliste und Statistik gliedern.', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  objektarten: { titel: 'Objektarten', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  kontaktarten: { titel: 'Kontaktarten', info: 'Auswahl für die Kontaktliste am Objekt.', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  intervalle: { titel: 'Intervalle (Verträge)', info: '„pro Monat“ = Einsätze je Monat; Monatsmenge = Menge je Einsatz × pro Monat. Genaue Wochentage und Monate stellst du je Position im Monatsplan ein.', spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'proMonat', l: 'pro Monat', t: 'num' }] },
  kundengruppen: { titel: 'Kundengruppen', info: 'Danach lassen sich Kundenliste und Statistik gliedern.', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  preislisten: { titel: 'Preislisten', info: 'Faktor auf den VK beim Einfügen eines Artikels (0,95 = −5 %).', spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'faktor', l: 'Faktor', t: 'num' }] },
  funktionen: { titel: 'Funktionen (Ansprechpartner)', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  anreden: { titel: 'Anreden', spalten: [{ k: 'name', l: 'Bezeichnung' }] },
  filialen: { titel: 'Filialen / Mandanten', info: 'Das Kürzel steht im Nummernschema als {F}.', spalten: [{ k: 'name', l: 'Bezeichnung' }, { k: 'kuerzel', l: 'Kürzel' }] },
  auftragsstatus: { titel: 'Auftragsstatus', spalten: [{ k: 'name', l: 'Bezeichnung' }] }
};
