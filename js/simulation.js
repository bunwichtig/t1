// Simulation eines großen Betriebs: Stammdaten, Verträge und alle Belege der letzten Jahre.
// Die Belege entstehen mit denselben Funktionen wie von Hand (ausAuftrag, festschreiben, kopiereBeleg), in der
// Reihenfolge ihres Datums, damit die Nummernkreise lückenlos laufen. Ohne DOM, läuft im Worker und in Node.
// Gleicher Startwert und gleicher Stichtag ergeben immer denselben Betrieb. Alle Namen sind erfunden.
import { byId, clone, r2, addDays, monthEnd } from './util.js';
import { ausAuftrag, festschreiben, kopiereBeleg, kundenName } from './beleg.js';
import { monatPlus, wochentag } from './plan.js';

export const UMFANG = { objekte: 600, vertraege: 1000, einzel: 300, monate: 36 };

// ---------- Zufall mit Startwert (mulberry32) ----------
function wuerfel(start) {
  let s = start >>> 0;
  const z = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return {
    ganz: (a, b) => a + Math.floor(z() * (b - a + 1)), chance: p => z() < p, aus: l => l[Math.floor(z() * l.length)],
    /** Auswahl nach Gewicht: [[wert, gewicht], …] */
    gewichtet(l) { let x = z() * l.reduce((t, [, g]) => t + g, 0); for (const [w, g] of l) if ((x -= g) < 0) return w; return l[l.length - 1][0]; },
    mische(l) { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(z() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  };
}

// ---------- Arbeitstage ----------
function ostersonntag(j) { // Gauß/Butcher
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${j}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String(n % 31 + 1).padStart(2, '0')}`;
}
const feiertage = new Map();
function feiertag(iso) { // bundesweite Feiertage
  const j = iso.slice(0, 4);
  if (!feiertage.has(j)) { const o = ostersonntag(Number(j)); feiertage.set(j, new Set([`${j}-01-01`, addDays(o, -2), addDays(o, 1), `${j}-05-01`, addDays(o, 39), addDays(o, 50), `${j}-10-03`, `${j}-12-25`, `${j}-12-26`])); }
  return feiertage.get(j).has(iso);
}
export function arbeitstag(iso) { while (wochentag(iso) > 5 || feiertag(iso)) iso = addDays(iso, 1); return iso; }

// ---------- Wortlisten ----------
const ORTE = [['19053', 'Schwerin', 'SN', 16], ['19055', 'Schwerin', 'SN', 12], ['19061', 'Schwerin', 'SN', 10], ['19063', 'Schwerin', 'SN', 8], ['23966', 'Wismar', 'SN', 9], ['18055', 'Rostock', 'SN', 8], ['18057', 'Rostock', 'SN', 5],
  ['19370', 'Parchim', 'SN', 4], ['18273', 'Güstrow', 'SN', 4], ['19288', 'Ludwigslust', 'SN', 3], ['19205', 'Gadebusch', 'SN', 2], ['20457', 'Hamburg', 'HH', 9], ['22045', 'Hamburg', 'HH', 7], ['22765', 'Hamburg', 'HH', 7], ['20095', 'Hamburg', 'HH', 6], ['21073', 'Hamburg', 'HH', 4], ['23552', 'Lübeck', 'HH', 4]];
const STRASSEN = ['Ahornweg', 'Am Kanal', 'Am Markt', 'Bahnhofstraße', 'Bergstraße', 'Birkenallee', 'Dorfstraße', 'Eichenweg', 'Feldstraße', 'Fischerstraße', 'Gartenstraße', 'Goethestraße', 'Hafenstraße', 'Hauptstraße', 'Industriestraße', 'Kastanienallee', 'Kirchstraße', 'Lange Straße', 'Lindenstraße', 'Mühlenstraße', 'Parkstraße', 'Poststraße', 'Ringstraße', 'Rosenweg', 'Schillerstraße', 'Schulstraße', 'Seestraße', 'Speicherstraße', 'Uferweg', 'Wallstraße', 'Werkstraße', 'Wiesenweg'];
const NACHNAMEN = ['Ahlers', 'Albrecht', 'Behn', 'Bergmann', 'Boysen', 'Carstens', 'Dittmer', 'Ehlers', 'Feddersen', 'Friedrich', 'Gerdes', 'Haase', 'Hansen', 'Hinrichs', 'Jacobs', 'Janssen', 'Kaya', 'Köster', 'Krüger', 'Lorenz', 'Lübbers', 'Martens', 'Möller', 'Nissen', 'Nowak', 'Ohlsen', 'Paulsen', 'Peters', 'Petrov', 'Radtke', 'Reimers', 'Sander', 'Schacht', 'Schröder', 'Stahl', 'Tietjen', 'Voigt', 'Wendt', 'Wulff', 'Yılmaz', 'Zander'];
const VORNAMEN = [['frau', ['Anja', 'Birte', 'Claudia', 'Dana', 'Elif', 'Frauke', 'Gesa', 'Heike', 'Ines', 'Julia', 'Katja', 'Lena', 'Maren', 'Nina', 'Petra', 'Silke', 'Tanja', 'Ulrike']], ['herr', ['Arne', 'Björn', 'Christian', 'Dirk', 'Emre', 'Frank', 'Gerd', 'Henning', 'Ingo', 'Jan', 'Karsten', 'Lars', 'Mathias', 'Nils', 'Olaf', 'Piotr', 'Ralf', 'Sven']]];
const EIGEN = ['Albatros', 'Ankerplatz', 'Backbord', 'Bernstein', 'Blaumeer', 'Brise', 'Deichblick', 'Dünengras', 'Ebbe & Flut', 'Fährmann', 'Findling', 'Flutlicht', 'Graureiher', 'Hafenblick', 'Hanseblick', 'Heidekraut', 'Kiebitz', 'Klabauter', 'Kompass', 'Kranich', 'Küstenwind', 'Leuchtturm', 'Lotse', 'Möwenflug', 'Nordstern', 'Ostwind', 'Reetdach', 'Sanddorn', 'Seeadler', 'Seerose', 'Steuerbord', 'Strandgut', 'Sturmvogel', 'Treibholz', 'Wattläufer', 'Wellenschlag', 'Windrose'];
const MARKER = [['Schlüsselkunde', 10], ['Alarmanlage', 14], ['Reinigung nach 18 Uhr', 12], ['Nur mit Anmeldung', 8], ['Qualitätskontrolle', 8], ['Allergiker im Haus', 3], ['Preisgespräch', 5], ['Vertretung einplanen', 5]];

// Kundengruppen: Anzahl Kunden, Objekte je Kunde (Gewicht), Objektarten, Preisliste, Zahlungsbedingungen
const GRUPPEN = [
  { id: 'hausverwaltung', kunden: 42, objekte: 235, arten: [['wohnanlage', 8], ['buero', 2]], preisliste: 'rahmen', zb: [['30_2_10', 6], ['14netto', 4]],
    name: (w, e) => `${e} ${w.aus(['Hausverwaltung', 'Immobilienverwaltung', 'Wohnungsverwaltung', 'Grundbesitz'])} ${w.aus(['GmbH', 'GmbH', 'GmbH & Co. KG'])}` },
  { id: 'oeffentlich', kunden: 14, objekte: 95, arten: [['schule', 5], ['kita', 4], ['buero', 3]], preisliste: 'oeffentlich', zb: [['30_2_10', 1]],
    name: (w, e) => `${w.aus(['Stadt', 'Gemeinde', 'Amt', 'Zweckverband'])} ${e}` },
  { id: 'gewerbe', kunden: 150, objekte: 210, arten: [['buero', 8], ['praxis', 5], ['handel', 4], ['hotel', 2], ['industrie', 3]], preisliste: 'standard', zb: [['14netto', 6], ['lastschrift7', 3], ['30_2_10', 2]],
    name: (w, e) => `${e} ${w.aus(['Steuerberatung', 'Logistik', 'Maschinenbau', 'Medizinzentrum', 'Einrichtungshaus', 'Hotelbetrieb', 'Ingenieurbüro', 'Autohaus', 'Handels', 'IT-Service', 'Druckerei', 'Versicherungsmakler'])} ${w.aus(['GmbH', 'GmbH', 'KG', 'GmbH & Co. KG', 'AG'])}` },
  { id: 'subunternehmer', kunden: 6, objekte: 20, arten: [['industrie', 3], ['handel', 2], ['buero', 2]], preisliste: 'standard', zb: [['30_3_7_2_14', 1]],
    name: (w, e) => `${e} Gebäudedienste GmbH` },
  { id: 'privat', kunden: 40, objekte: 40, arten: [['privat', 1]], preisliste: 'standard', zb: [['14netto', 3], ['lastschrift7', 2]] }
];

// Objektarten: Fläche, Leistungswert m²/Std, Artikel der Unterhaltsreinigung, übliche Intervalle, Bezeichnungen
const ARTEN = {
  buero: { flaeche: [180, 2600], lw: 240, artikel: 'a1', iv: [['arbeitstaeglich', 3], ['3xwoche', 4], ['2xwoche', 3], ['woechentlich', 2]], namen: ['Bürohaus', 'Verwaltungsgebäude', 'Geschäftsstelle', 'Büroetage'] },
  praxis: { flaeche: [110, 420], lw: 150, artikel: 'a1', iv: [['arbeitstaeglich', 6], ['3xwoche', 2]], namen: ['Hausarztpraxis', 'Zahnarztpraxis', 'Physiotherapie', 'Gemeinschaftspraxis'] },
  schule: { flaeche: [900, 3800], lw: 300, artikel: 'a15', iv: [['arbeitstaeglich', 1]], namen: ['Grundschule', 'Regionale Schule', 'Turnhalle', 'Berufsschule'] },
  kita: { flaeche: [260, 900], lw: 180, artikel: 'a15', iv: [['arbeitstaeglich', 1]], namen: ['Kita', 'Hort', 'Kindergarten'] },
  wohnanlage: { flaeche: [250, 2400], namen: ['Wohnanlage', 'Wohnpark', 'Mehrfamilienhaus', 'Wohnhof'] },
  industrie: { flaeche: [900, 7500], lw: 1100, artikel: 'a16', iv: [['2xwoche', 3], ['woechentlich', 3], ['3xwoche', 2]], namen: ['Produktionshalle', 'Lagerhalle', 'Logistikzentrum', 'Werkstatt'] },
  handel: { flaeche: [200, 1500], lw: 380, artikel: 'a1', iv: [['3xwoche', 4], ['arbeitstaeglich', 3], ['2xwoche', 2]], namen: ['Filiale', 'Fachmarkt', 'Ladengeschäft', 'Ausstellung'] },
  hotel: { flaeche: [300, 1600], lw: 210, artikel: 'a1', iv: [['arbeitstaeglich', 4], ['3xwoche', 1]], namen: ['Hotel', 'Pension', 'Restaurant'] },
  privat: { flaeche: [90, 260], lw: 55, artikel: 'a14', iv: [['14taegig', 5], ['woechentlich', 4]], namen: ['Einfamilienhaus', 'Doppelhaushälfte', 'Wohnung'] }
};
const PLANTAGE = { arbeitstaeglich: [[1, 2, 3, 4, 5]], '3xwoche': [[1, 3, 5]], '2xwoche': [[1, 4], [2, 5], [2, 4]], woechentlich: [[1], [2], [3], [4], [5]] };

const ZUSATZARTIKEL = [
  ['a14', 'L1009', 'Haushaltsreinigung', 'leistung', 'unterhalt', 'std', 20.8, 31.5, 60, 'Küche, Bad, Böden und Oberflächen nach Absprache.'],
  ['a15', 'L1010', 'Unterhaltsreinigung Schule und Kita', 'leistung', 'unterhalt', 'std', 21.4, 33.5, 60, 'Klassen- und Gruppenräume, Flure und Sanitärbereiche gemäß Reinigungsplan.'],
  ['a16', 'L1011', 'Hallenreinigung maschinell', 'leistung', 'unterhalt', 'std', 25.5, 41, 60, 'Hallenboden mit Aufsitzmaschine, Randbereiche von Hand.'],
  ['a17', 'L1012', 'Winterdienst – Bereitschaft', 'leistung', 'winter', 'monat', 32, 68, 0, 'Bereitschaft in der Saison, verteilt auf zwölf Monatsraten.'],
  ['a18', 'L1013', 'Pflege der Außenanlagen', 'leistung', 'aussen', 'std', 22.5, 36, 60, 'Wege und Stellplätze fegen, Unrat aufnehmen, Papierkörbe leeren.'],
  ['a19', 'L1014', 'Müllplatz- und Tonnendienst', 'leistung', 'aussen', 'einsatz', 11, 18.5, 20, 'Tonnen bereitstellen und zurückholen, Müllplatz fegen.'],
  ['a20', 'M2005', 'Toilettenpapier 3-lagig, 72 Rollen', 'material', 'hygiene', 'kart', 19.8, 32.9, 0, 'Recyclingpapier, 250 Blatt je Rolle.'],
  ['a21', 'M2006', 'Seifencreme 5-l-Kanister', 'material', 'hygiene', 'stk', 8.6, 14.9, 0, 'Milde Waschlotion für Nachfüllspender.']
].map(([id, nr, bezeichnung, artId, gruppeId, einheitId, ek, vk, minuten, langtext]) => ({ id, nr, bezeichnung, artId, gruppeId, einheitId, ek, vk, mwstId: '19', langtext, lieferant: '', lieferantArtNr: '', minuten, bestand: artId === 'material' ? 80 : null, ean: '', aktiv: true }));

function iban(w) {
  const bban = '99999999' + String(w.ganz(1, 999999999)).padStart(10, '0'); // Bankleitzahl gibt es nicht, Prüfziffer stimmt
  return `DE${String(98n - BigInt(bban + '131400') % 97n).padStart(2, '0')}${bban}`;
}
const kuerzel = t => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- Stammdaten ----------
function stammdaten(db, w, heute, umfang) {
  const ortsliste = ORTE.map(o => [o, o[3]]), adresse = ort => ({ strasse: `${w.aus(STRASSEN)} ${w.ganz(1, 98)}`, plz: ort[0], ort: ort[1], land: 'DE' });
  const person = () => { const [anredeId, namen] = w.aus(VORNAMEN); return { anredeId, vorname: w.aus(namen), nachname: w.aus(NACHNAMEN) }; };
  const leer = () => ({ abweichend: false, name: '', zusatz: '', strasse: '', plz: '', ort: '', land: 'DE' });
  const namen = new Set(), einmalig = f => { for (let i = 0; ; i++) { const n = f() + (i > 60 ? ' ' + i : ''); if (!namen.has(n)) { namen.add(n); return n; } } };
  const summe = GRUPPEN.reduce((t, g) => t + g.objekte, 0);
  let rest = umfang.objekte;
  GRUPPEN.forEach((g, gi) => {
    const anzahl = gi === GRUPPEN.length - 1 ? rest : Math.round(g.objekte / summe * umfang.objekte); rest -= anzahl;
    const kunden = Array.from({ length: Math.min(anzahl, Math.max(1, Math.round(g.kunden / summe * umfang.objekte))) }, () => {
      const privat = g.id === 'privat', p = person(), nr = String(10001 + db.kunden.length), ort = w.gewichtet(ortsliste);
      const firma = privat ? '' : einmalig(() => g.name(w, w.aus(EIGEN))), web = privat ? '' : `${kuerzel(firma)}.example`;
      const zb = w.gewichtet(g.zb), konto = zb === 'lastschrift7', name = privat ? `${p.vorname} ${p.nachname}` : firma;
      const k = { id: 'k' + (db.kunden.length + 1), nr, typ: privat ? 'privat' : 'firma', anredeId: privat ? p.anredeId : 'firma', firma, vorname: privat ? p.vorname : '', nachname: privat ? p.nachname : '', zusatz: '',
        ...adresse(ort), telefon: `0385 555${w.ganz(1000, 9999)}`, email: privat ? `${kuerzel(p.vorname)}.${kuerzel(p.nachname)}@mail.example` : `rechnung@${web}`, web: web && 'www.' + web,
        ustId: privat || g.id === 'oeffentlich' ? '' : 'DE' + w.ganz(200000000, 399999999), steuernr: '', gruppeId: g.id, rabatt: 0, preislisteId: g.preisliste, status: 'aktiv', notizen: '',
        finanzen: { kontoinhaber: konto ? name : '', iban: konto ? iban(w) : '', bic: '', bank: konto ? 'Demo-Bank' : '', sepaMandatRef: konto ? 'M-' + nr : '', sepaMandatDatum: konto ? '2018-01-02' : '', sepaArt: konto ? (privat ? 'CORE' : 'B2B') : '',
          zahlungsbedingungId: zb, kreditlimit: privat ? 1000 : w.aus([5000, 10000, 25000, 50000]), debitorKonto: nr, leitwegId: g.id === 'oeffentlich' ? `13${w.ganz(100000, 999999)}-SIM${nr}-${w.ganz(10, 99)}` : '' },
        ansprechpartner: privat ? [] : Array.from({ length: w.ganz(1, 3) }, (_, i) => { const x = person(); return { id: `ap${nr}-${i}`, ...x, funktionId: w.aus(i ? ['buchhaltung', 'hausmeister', 'einkauf'] : ['objektleitung', 'verwaltung', 'gf']), abteilung: '',
          telefon: `0385 555${w.ganz(1000, 9999)}`, mobil: '', email: `${kuerzel(x.nachname)}@${web}`, geburtstag: '', haupt: !i, objektIds: [] }; }) };
      db.kunden.push(k); return { k, ort };
    });
    for (let i = 0; i < anzahl; i++) {
      // Jeder Kunde hat mindestens ein Objekt, die ersten in der Liste sind die größeren
      const { k, ort: sitz } = i < kunden.length ? kunden[i] : kunden[Math.min(w.ganz(0, kunden.length - 1), w.ganz(0, kunden.length - 1))];
      const artId = w.gewichtet(g.arten), a = ARTEN[artId], n = db.objekte.length + 1, ort = g.id === 'privat' || w.chance(.5) ? sitz : w.gewichtet(ortsliste);
      const adr = g.id === 'privat' ? { strasse: k.strasse, plz: k.plz, ort: k.ort, land: 'DE' } : adresse(ort);
      const bezeichnung = g.id === 'privat' ? `${w.aus(a.namen)} ${k.nachname}` : `${w.aus(a.namen)} ${adr.strasse}`;
      const o = { id: 'o' + n, nr: 'OB-' + String(n).padStart(4, '0'), kundeId: k.id, bezeichnung, objektartId: artId, filialeId: ort[2], status: 'aktiv',
        flaeche: Math.round((a.flaeche[0] + (a.flaeche[1] - a.flaeche[0]) * (w.ganz(0, 100) / 100) ** 2) / 10) * 10, zugang: w.aus(['Schlüssel im Schlüsselkasten', 'Transponder beim Objektleiter', 'Zugang über Hausmeister', 'Code beim Objektleiter', '']), notizen: '',
        objektadresse: { name: g.id === 'privat' ? kundenName(k) : bezeichnung, zusatz: '', ...adr }, rechnungsadresse: leer(), lieferadresse: leer(), zahlungsbedingungId: '', steuerfallId: g.id === 'subunternehmer' ? '13b' : 'normal',
        leistungsgruppen: [], marker: [], kontakte: [] };
      if (g.id === 'hausverwaltung' && w.chance(.6)) o.rechnungsadresse = { abweichend: true, name: `WEG ${adr.strasse}`, zusatz: `c/o ${k.firma}`, strasse: k.strasse, plz: k.plz, ort: k.ort, land: 'DE' };
      for (let m = w.gewichtet([[0, 6], [1, 4], [2, 1]]); m > 0; m--) { const x = w.gewichtet(MARKER); if (!o.marker.includes(x)) o.marker.push(x); }
      for (let c = w.ganz(0, 4); c > 0; c--) o.kontakte.push({ id: `ko${n}-${c}`, datum: addDays(heute, -w.ganz(3, 900)), art: w.aus(['anruf', 'mail', 'besuch']), notiz: w.aus(['Objektbegehung, alles in Ordnung', 'Nachreinigung im Eingang besprochen', 'Neuer Schlüssel übergeben', 'Fragt nach Termin für die Glasreinigung', 'Zufrieden mit dem neuen Team', 'Vertretung im Urlaub abgestimmt']), wieder: '' });
      o.kontakte.sort((x, y) => y.datum.localeCompare(x.datum));
      if (o.kontakte[0] && w.chance(.06)) o.kontakte[0].wieder = addDays(heute, w.ganz(-5, 60));
      k.ansprechpartner.forEach((ap, j) => { if (!j || w.chance(.3)) ap.objektIds.push(o.id); });
      db.objekte.push(o);
    }
  });
}

// ---------- Aufträge ----------
function auftraege(db, w, ersterMonat, letzterMonat, heute, umfang) {
  const kundeVon = o => byId(db.kunden, o.kundeId), jeJahr = {}, viertel = n => Math.max(1, Math.round(n * 4) / 4);
  const position = (o, artikelId, menge, x = {}) => {
    const a = byId(db.artikel, artikelId), faktor = byId(db.config.preislisten, kundeVon(o).preislisteId)?.faktor || 1;
    return { typ: 'artikel', artikelId, nr: a.nr, bezeichnung: a.bezeichnung, langtext: '', menge, einheitId: a.einheitId, preis: r2(a.vk * faktor), rabatt: 0, mwstId: a.mwstId, artId: a.artId, flag: 'normal', intervallId: '', ...x };
  };
  const plan = (stufe, monate = {}) => ({ stufen: [{ ab: '', menge: null, ...stufe }], monate });
  const neu = (o, art, titel, daten, positionen) => {
    const jahr = daten.datum.slice(0, 4); jeJahr[jahr] = (jeJahr[jahr] || 0) + 1;
    const a = { id: 'au' + (db.auftraege.length + 1), nr: `AU-${jahr}-${String(jeJahr[jahr]).padStart(4, '0')}`, objektId: o.id, titel: `${titel} ${o.bezeichnung}`, art, statusId: 'aktiv', von: '', bis: '',
      bestellnr: kundeVon(o).gruppeId === 'oeffentlich' ? `BANF-${jahr}-${w.ganz(1000, 9999)}` : '', steuerfallId: '', zahlungsbedingungId: '', notiz: '', ...daten, positionen: positionen.map((p, i) => ({ id: 'p' + (i + 1), ...p })) };
    db.auftraege.push(a);
    for (const p of positionen) { const g = byId(db.artikel, p.artikelId); if (g?.artId === 'leistung' && !o.leistungsgruppen.includes(g.gruppeId)) o.leistungsgruppen.push(g.gruppeId); }
    return a;
  };
  /** Verträge laufen alle schon vor dem ersten Monat, damit jeder Monat gleich viele Rechnungen hat */
  const beginn = () => { const von = monatPlus(ersterMonat, -w.ganz(0, 60)) + '-01'; return { von, datum: addDays(von, -w.ganz(10, 45)) }; };

  const haupt = o => {
    const art = ARTEN[o.objektartId];
    if (o.objektartId === 'wohnanlage') {
      const haeuser = Math.max(1, Math.round(o.flaeche / 260)), iv = w.gewichtet([['woechentlich', 7], ['14taegig', 3]]);
      const x = { langtext: haeuser > 1 ? `Haus 1 bis ${haeuser}` : '', intervallId: iv };
      if (w.chance(.4)) x.plan = iv === 'woechentlich' ? plan({ art: 'woche', alle: 1, tage: [w.ganz(1, 5)] }) : plan({ art: w.aus(['gerade', 'ungerade']), tage: [w.ganz(1, 5)] });
      return neu(o, 'vertrag', 'Treppenhausreinigung', beginn(), [position(o, 'a4', haeuser, x)]);
    }
    const iv = w.gewichtet(art.iv), x = { intervallId: iv };
    if (PLANTAGE[iv] && w.chance(.35)) x.plan = plan({ art: 'woche', alle: 1, tage: w.aus(PLANTAGE[iv]) });
    const pos = [position(o, art.artikel, viertel(o.flaeche / art.lw), x)];
    if (o.objektartId !== 'privat' && w.chance(.4)) pos.push(position(o, 'a3', Math.round(o.flaeche * .16), { intervallId: 'quartal', plan: plan({ art: 'monat', alle: 3, modus: 'wochentag', nte: [w.ganz(1, 4)], tage: [w.ganz(1, 5)] }) }));
    if (!['privat', 'industrie'].includes(o.objektartId) && w.chance(.45)) {
      const n = Math.max(1, Math.round(o.flaeche / 450));
      pos.push(position(o, 'a10', n, { intervallId: 'monatlich' }));
      if (w.chance(.5)) pos.push(position(o, 'a20', n, { intervallId: 'monatlich' }));
      pos.unshift({ typ: 'titel', bezeichnung: 'Reinigung' }); pos.splice(pos.findIndex(p => p.artId === 'material'), 0, { typ: 'titel', bezeichnung: 'Verbrauchsmaterial' });
    }
    return neu(o, 'vertrag', 'Unterhaltsreinigung', beginn(), pos);
  };
  const zusatz = {
    glas: o => neu(o, 'vertrag', 'Glasreinigung', beginn(), [position(o, 'a3', Math.max(20, Math.round(o.flaeche * .08)), { langtext: 'Eingang, Schaufenster und Glastüren', intervallId: 'monatlich' })]),
    winter: o => {
      const monate = {}; // Räumeinsätze stehen als Monatswerte im Plan, im Sommer keine
      for (let m = ersterMonat; m <= letzterMonat; m = monatPlus(m, 1)) { const n = { 12: w.ganz(0, 5), '01': w.ganz(1, 9), '02': w.ganz(0, 7), '03': w.ganz(0, 2), 11: w.ganz(0, 1) }[m.slice(5)]; if (n) monate[m] = { einsaetze: n }; }
      return neu(o, 'vertrag', 'Winterdienst', beginn(), [position(o, 'a17', 1, { intervallId: 'monatlich' }), position(o, 'a7', 1, { langtext: 'nach Einsatznachweis', plan: plan({ art: 'fest', anzahl: 0 }, monate) })]);
    },
    aussen: o => neu(o, 'vertrag', 'Außenanlagen', beginn(), [position(o, 'a18', viertel(Math.min(5, o.flaeche / 700)), { intervallId: w.aus(['woechentlich', '14taegig']) }), position(o, 'a19', 1, { intervallId: 'woechentlich' })]),
    material: o => neu(o, 'vertrag', 'Hygieneservice', beginn(), [position(o, 'a20', w.ganz(1, 4), { intervallId: 'monatlich' }), position(o, 'a21', w.ganz(1, 4), { intervallId: 'monatlich' }), position(o, 'a12', w.ganz(2, 8), { intervallId: 'monatlich' })])
  };
  // Erst je Objekt ein Hauptvertrag, dann Zusatzverträge, je Art höchstens einer am Objekt
  db.objekte.slice(0, umfang.vertraege).forEach(haupt);
  const moeglich = db.objekte.filter(o => o.objektartId !== 'privat').flatMap(o => (o.objektartId === 'wohnanlage' ? ['winter', 'aussen'] : ['winter', 'glas', 'aussen', 'material']).map(z => [o, z]));
  w.mische(moeglich).slice(0, Math.max(0, umfang.vertraege - db.objekte.length)).forEach(([o, z]) => zusatz[z](o));

  // Einzelaufträge, gleichmäßig über die Zeit; die letzten sind noch in Arbeit
  const tage = Math.round((Date.parse(heute) - Date.parse(ersterMonat + '-01')) / 864e5), gewerblich = db.objekte.filter(o => o.objektartId !== 'privat');
  for (let i = 0; i < umfang.einzel; i++) {
    const datum = arbeitstag(addDays(ersterMonat + '-01', Math.min(tage - 7, Math.round(i / umfang.einzel * tage)))), o = w.aus(gewerblich), von = arbeitstag(addDays(datum, w.ganz(14, 45))), bis = arbeitstag(addDays(von, w.ganz(0, 3)));
    const m2 = Math.min(900, Math.round(o.flaeche * w.aus([.3, .5, .8])));
    const [titel, pos] = w.aus([
      () => ['Grundreinigung', [position(o, 'a2', m2), position(o, 'a9', w.ganz(1, 4))]],
      () => ['Teppichreinigung', [position(o, 'a5', m2)]],
      () => ['Bauendreinigung', [position(o, 'a6', w.ganz(8, 70)), position(o, 'a12', w.ganz(2, 10))]],
      () => ['Glas- und Rahmenreinigung', [position(o, 'a3', m2), position(o, 'a13', w.ganz(1, 3))]]
    ])();
    neu(o, 'einzel', titel, { datum, von, bis, statusId: von > heute ? w.gewichtet([['anfrage', 2], ['angebot', 4], ['aktiv', 5]]) : w.chance(.06) ? 'storniert' : bis <= heute ? 'erledigt' : 'aktiv' }, pos);
  }
}

// ---------- Belege ----------
/** Gleiche Teile der Snapshots nur einmal halten. Der Inhalt bleibt vollständig, der Speicherbedarf sinkt stark. */
function teiler() {
  const da = new Map(), eins = (k, x) => { if (!da.has(k)) da.set(k, x); return da.get(k); };
  return b => {
    const s = b.snapshot; if (!s) return b;
    for (const f of ['art', 'steuerfall', 'zahlungsbedingung', 'zahlart']) if (s[f]) s[f] = eins(f + s[f].id, s[f]);
    for (const f of ['firma', 'einheiten', 'mwst']) s[f] = eins(f, s[f]);
    for (const f of ['kunde', 'objekt', 'kundenadresse', 'rechnungsadresse', 'objektadresse', 'lieferadresse']) s[f] = eins(f + b.objektId, s[f]);
    if (s.auftrag) s.auftrag = eins('auftrag' + b.auftragId, s.auftrag);
    return b;
  };
}

function belege(db, w, monate, heute, fortschritt) {
  const teile = teiler(), ereignisse = [];
  let nr = 0, pnr = 0;
  const am = (datum, tun) => { if (datum <= heute) ereignisse.push({ datum, i: ereignisse.length, tun }); };
  const uhr = d => `${d}T${String(8 + nr % 9).padStart(2, '0')}:${String(nr % 60).padStart(2, '0')}:00.000Z`;
  const ablegen = (b, datum, fest = true) => {
    b.id = 'b' + (++nr); b.datum = datum; b.erstellt = uhr(datum); b.positionen.forEach(p => p.id = 'bp' + (++pnr));
    if (fest) { festschreiben(db, b); b.gebucht = b.erstellt; teile(b); }
    db.belege.push(b); return b;
  };
  // Zahlungsweise je Kunde: pünktlich, langsam oder schlecht
  const moral = new Map(db.kunden.map(k => [k.id, w.gewichtet([['gut', 72], ['langsam', 22], ['schlecht', 6]])]));
  const bezahle = b => {
    const z = b.snapshot.zahlung, m = moral.get(b.kundeId);
    if (w.chance({ gut: .0003, langsam: .002, schlecht: .02 }[m])) return; // bleibt offen
    const tag = b.snapshot.zahlart?.id === 'lastschrift' ? z.faellig : z.skonto.length && m === 'gut' && w.chance(.7) ? addDays(z.skonto[0].datum, -w.ganz(0, 3)) : addDays(z.faellig, m === 'gut' ? w.ganz(-6, 1) : m === 'langsam' ? w.ganz(2, 24) : w.ganz(15, 75));
    const d = arbeitstag(tag); if (d <= heute) b.bezahlt = d;
  };

  monate.forEach(m => {
    const tag = arbeitstag(monatPlus(m, 1) + '-01');
    for (const a of db.auftraege) if (a.art === 'vertrag') {
      const fall = w.gewichtet([['', 992], ['storno', 3], ['minderung', 5]]), spaeter = arbeitstag(addDays(tag, w.ganz(5, 14)));
      let re;
      am(tag, () => { re = ablegen(ausAuftrag(db, a, 'RE', { monat: m, datum: tag }), tag); if (fall !== 'storno' || spaeter > heute) bezahle(re); });
      if (fall === 'storno') am(spaeter, () => { // falsche Rechnung: stornieren, Korrektur schreiben, neu berechnen
        re.status = 'storniert'; ablegen(kopiereBeleg(db, re, 'GS'), spaeter);
        const neu = ausAuftrag(db, a, 'RE', { monat: m, datum: spaeter }); neu.vorgaengerId = re.id; bezahle(ablegen(neu, spaeter));
      });
      if (fall === 'minderung') am(spaeter, () => { // ausgefallene Leistung: ein Teil der ersten Position wird gutgeschrieben
        const gs = kopiereBeleg(db, re, 'GS'), p = gs.positionen.find(x => x.typ === 'artikel');
        gs.positionen = [{ ...p, menge: r2(p.menge * w.ganz(5, 25) / 100), langtext: 'Ausgefallene Leistung' }]; gs.titel = 'Minderung – ' + re.titel;
        ablegen(gs, spaeter); if (re.bezahlt) gs.bezahlt = re.bezahlt > spaeter ? re.bezahlt : spaeter;
      });
    }
  });
  for (const a of db.auftraege) if (a.art === 'einzel' && a.statusId !== 'anfrage') {
    let an; am(a.datum, () => { an = ablegen(ausAuftrag(db, a, 'AN'), a.datum); });
    if (['angebot', 'storniert'].includes(a.statusId)) continue;
    const ab = arbeitstag(addDays(a.datum, w.ganz(2, 7))), re = arbeitstag(addDays(a.bis, w.ganz(1, 6)));
    am(ab, () => ablegen(kopiereBeleg(db, an, 'AB'), ab));
    if (a.positionen.some(p => p.artId === 'material')) am(a.von, () => ablegen(ausAuftrag(db, a, 'LS'), a.von));
    if (a.statusId === 'erledigt') am(re > heute ? heute : re, () => { const b = ablegen(ausAuftrag(db, a, 'RE'), re > heute ? heute : re, re <= heute); if (re <= heute) bezahle(b); }); // Neuestes noch als Entwurf
  }
  ereignisse.sort((x, y) => x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : x.i - y.i);
  ereignisse.forEach((e, i) => { if (i % 500 === 0) fortschritt(i / ereignisse.length); e.tun(); });
}

/**
 * Erzeugt den ganzen Betrieb.
 * @param basis { config, artikel } aus den Festdaten
 * @param o { heute: "2026-12-24", start: Startwert, umfang, fortschritt: anteil => void }
 */
export function simuliere(basis, { heute, start = 2026, umfang = UMFANG, fortschritt = () => {} }) {
  const w = wuerfel(start), config = clone(basis.config);
  config.zaehler = {};
  config.artikelgruppen.push({ id: 'aussen', name: 'Außenanlagen', artId: 'leistung' });
  const db = { config, kunden: [], objekte: [], artikel: [...clone(basis.artikel), ...ZUSATZARTIKEL.map(clone)], auftraege: [], belege: [] };
  // letzter Monat, dessen Rechnungslauf schon war
  let letzter = monatPlus(heute.slice(0, 7), -1); if (arbeitstag(heute.slice(0, 7) + '-01') > heute) letzter = monatPlus(letzter, -1);
  const monate = Array.from({ length: umfang.monate }, (_, i) => monatPlus(letzter, i - umfang.monate + 1));
  stammdaten(db, w, heute, umfang);
  auftraege(db, w, monate[0], monatPlus(heute.slice(0, 7), 0), heute, umfang);
  belege(db, w, monate, heute, fortschritt);
  return { db, info: { erstellt: new Date().toISOString(), stand: heute, von: monate[0], bis: letzter, bisTag: monthEnd(letzter), anzahl: Object.fromEntries(['kunden', 'objekte', 'auftraege', 'belege'].map(n => [n, db[n].length])) } };
}
