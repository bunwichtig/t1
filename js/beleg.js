// Belege: Entwurf aus Auftrag anlegen, Kontext auflösen, festschreiben.
// Ein Beleg im Status "entwurf" liest Kunde/Objekt live; beim Festschreiben wird alles
// (Adressen, Firma, Summen, Zahlungsbedingung) als snapshot eingefroren – so bleibt eine
// geschriebene Rechnung unverändert, auch wenn sich Stammdaten später ändern.
import { byId, clone, today, uid, monthEnd } from './util.js';
import { berechne, nummeriere, positionenFuer, zahlung } from './calc.js';
import { monatsPositionen } from './plan.js';
import { naechsteNummer } from './nummern.js';

export function kundenName(k) {
  if (!k) return '';
  if (k.typ === 'firma' && k.firma) return k.firma;
  return [k.vorname, k.nachname].filter(Boolean).join(' ');
}
export function anredeZeile(k, cfg) {
  if (!k || k.typ === 'firma') return '';
  return byId(cfg.anreden, k.anredeId)?.name || '';
}
const adr = (a) => ({ name: a.name || '', zusatz: a.zusatz || '', strasse: a.strasse || '', plz: a.plz || '', ort: a.ort || '', land: a.land || 'DE' });

/** Löst alle Bezüge eines Belegs auf (live oder aus snapshot). */
export function kontext(b, db) {
  if (b.snapshot) return b.snapshot;
  const cfg = db.config;
  const auftrag = byId(db.auftraege, b.auftragId);
  const objekt = byId(db.objekte, b.objektId || auftrag?.objektId);
  const kunde = byId(db.kunden, b.kundeId || objekt?.kundeId);
  const art = byId(cfg.belegarten, b.art);
  const kAdr = kunde ? adr({ name: kundenName(kunde), zusatz: kunde.zusatz, strasse: kunde.strasse, plz: kunde.plz, ort: kunde.ort, land: kunde.land }) : adr({});
  if (kunde && kunde.typ !== 'firma') kAdr.anrede = anredeZeile(kunde, cfg);
  const rechnungsadresse = objekt?.rechnungsadresse?.abweichend ? adr(objekt.rechnungsadresse) : kAdr;
  const objektadresse = objekt ? adr(objekt.objektadresse) : kAdr;
  const lieferadresse = objekt?.lieferadresse?.abweichend ? adr(objekt.lieferadresse) : objektadresse;
  const steuerfallId = cfg.firma?.kleinunternehmer ? 'ku19' : (b.steuerfallId || auftrag?.steuerfallId || objekt?.steuerfallId || 'normal');
  const zbId = b.zahlungsbedingungId || auftrag?.zahlungsbedingungId || objekt?.zahlungsbedingungId || kunde?.finanzen?.zahlungsbedingungId || '14netto';
  const zb = byId(cfg.zahlungsbedingungen, zbId);
  const summen = berechne(b.positionen, steuerfallId, cfg);
  const datum = b.datum || today();
  const zahl = zahlung(zb, datum, summen.brutto, { iban: kunde?.finanzen?.iban, mandat: kunde?.finanzen?.sepaMandatRef });
  return {
    art: art ? clone(art) : null,
    firma: clone(cfg.firma),
    kunde: kunde ? {
      id: kunde.id, nr: kunde.nr, name: kundenName(kunde), typ: kunde.typ, ustId: kunde.ustId, steuernr: kunde.steuernr, email: kunde.email,
      gruppeId: kunde.gruppeId, leitwegId: kunde.finanzen?.leitwegId || '', iban: kunde.finanzen?.iban || '', bic: kunde.finanzen?.bic || '',
      kontoinhaber: kunde.finanzen?.kontoinhaber || '', mandat: kunde.finanzen?.sepaMandatRef || '', mandatDatum: kunde.finanzen?.sepaMandatDatum || '',
      ansprechpartner: (kunde.ansprechpartner || []).find(a => a.haupt) || null
    } : null,
    objekt: objekt ? { id: objekt.id, nr: objekt.nr, bezeichnung: objekt.bezeichnung, filiale: byId(cfg.filialen, objekt.filialeId)?.kuerzel || '' } : null,
    auftrag: auftrag ? { id: auftrag.id, nr: auftrag.nr, titel: auftrag.titel } : null,
    kundenadresse: kAdr, rechnungsadresse, objektadresse, lieferadresse,
    steuerfall: clone(byId(cfg.steuerfaelle, steuerfallId) || { id: 'normal', name: 'Normal', kategorie: 'S' }),
    zahlungsbedingung: zb ? clone(zb) : null,
    zahlart: zb ? clone(byId(cfg.zahlarten, zb.zahlartId) || null) : null,
    zahlung: zahl,
    summen,
    posNr: nummeriere(b.positionen),
    einheiten: clone(cfg.einheiten),
    mwst: clone(cfg.mwst)
  };
}

/** Neuer Beleg-Entwurf aus einem Auftrag. opts.monat = "2026-11" für Vertrags-Monatsrechnung */
export function ausAuftrag(db, auftrag, artId, opts = {}) {
  const cfg = db.config, art = byId(cfg.belegarten, artId);
  const objekt = byId(db.objekte, auftrag.objektId);
  let pos = clone(auftrag.positionen);
  let von = auftrag.von, bis = auftrag.bis, titel = auftrag.titel;
  if (auftrag.art === 'vertrag' && opts.monat) {
    pos = monatsPositionen(pos, auftrag, opts.monat, cfg);
    von = opts.monat + '-01'; bis = monthEnd(opts.monat);
    const [y, m] = opts.monat.split('-');
    titel = `${auftrag.titel} – ${m}/${y}`;
  }
  pos = positionenFuer(art, pos).map(({ plan, ...p }) => ({ ...p, id: uid('p') })); // der Monatsplan bleibt beim Auftrag
  return {
    id: uid('b'), art: artId, nr: '', status: 'entwurf', datum: opts.datum || today(),
    auftragId: auftrag.id, objektId: auftrag.objektId, kundeId: objekt?.kundeId || '',
    titel, bestellnr: auftrag.bestellnr || '', leistungVon: von || '', leistungBis: bis || '',
    steuerfallId: '', zahlungsbedingungId: '', kopftext: art.kopftext || '', fusstext: art.fusstext || '',
    positionen: pos, vorgaengerId: opts.vorgaengerId || '', snapshot: null, erstellt: new Date().toISOString()
  };
}

/** Freier Beleg ohne Auftrag */
export function leererBeleg(db, artId, objektId) {
  const art = byId(db.config.belegarten, artId), objekt = byId(db.objekte, objektId);
  return {
    id: uid('b'), art: artId, nr: '', status: 'entwurf', datum: today(), auftragId: '', objektId, kundeId: objekt?.kundeId || '',
    titel: art.name, bestellnr: '', leistungVon: '', leistungBis: '', steuerfallId: '', zahlungsbedingungId: '',
    kopftext: art.kopftext || '', fusstext: art.fusstext || '', positionen: [], vorgaengerId: '', snapshot: null, erstellt: new Date().toISOString()
  };
}

/** Beleg in andere Art kopieren (Angebot → Auftragsbestätigung → Rechnung …) */
export function kopiereBeleg(db, b, artId) {
  const art = byId(db.config.belegarten, artId);
  return {
    ...clone(b), id: uid('b'), art: artId, nr: '', status: 'entwurf', datum: today(), snapshot: null, vorgaengerId: b.id,
    kopftext: art.kopftext || '', fusstext: art.fusstext || '',
    positionen: positionenFuer(art, clone(b.positionen)).map(p => ({ ...p, id: uid('p') })), erstellt: new Date().toISOString()
  };
}

/** Nächste Nummer für einen Entwurf, ohne sie zu vergeben: { nr, key, next } */
export function nummerFuer(db, b, k = kontext(b, db)) {
  return naechsteNummer(db.config, b.art, {
    datum: b.datum, filiale: k.objekt?.filiale || byId(db.config.filialen, db.config.firma.standardFilialeId)?.kuerzel || '',
    kundennr: k.kunde?.nr, objektnr: k.objekt?.nr
  });
}

/** Festschreiben: Nummer ziehen, Zähler erhöhen, Kontext einfrieren. Verändert b und db.config.zaehler. */
export function festschreiben(db, b) {
  if (b.status !== 'entwurf') throw new Error('Beleg ist schon festgeschrieben.');
  const n = nummerFuer(db, b);
  db.config.zaehler = { ...(db.config.zaehler || {}), [n.key]: n.next };
  b.nr = n.nr; b.status = 'gebucht'; b.gebucht = new Date().toISOString();
  b.snapshot = kontext({ ...b, snapshot: null }, db);
  return b;
}
