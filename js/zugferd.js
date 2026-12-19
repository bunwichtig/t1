// ZUGFeRD 2.x / Factur-X – XML im Format UN/CEFACT CII D16B (CrossIndustryInvoice)
// =====================================================================================
// Profile:
//   "en16931"  → ZUGFeRD COMFORT = EN 16931 (die „16er Norm“), Guideline urn:cen.eu:en16931:2017
//   "extended" → ZUGFeRD EXTENDED, Guideline urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended
//
// Die Kommentare nennen die Business-Terms (BT-x / BG-x) aus EN 16931-1, damit man jede Zeile
// gegen die Norm prüfen kann. Die Reihenfolge der Elemente folgt dem XSD – CII ist hier streng,
// eine vertauschte Reihenfolge macht die Datei ungültig.
//
// Rechenregeln (identisch mit calc.js):
//   BT-148 Bruttopreis = Artikelpreis, BT-147 Rabatt je Einheit, BT-146 Nettopreis = runde4(Preis × (1 − Rabatt))
//   BT-131 Zeilennetto = runde2(Menge × Nettopreis)
//   BT-117 Steuer je Kategorie/Satz = runde2(Basis × Satz)   (BR-CO-17)
//
// Ausgabe: { xml, fehler: [...], hinweise: [...] }
//   fehler   = Pflichtangaben fehlen oder Regel verletzt → Datei wäre ungültig
//   hinweise = formal gültig, aber fachlich prüfen (z. B. Leitweg-ID, Leistungsdatum)
import { ymd, r2, byId } from './util.js';
import { zaehlt, nettoPreis, zeilenSumme, steuerFuer } from './calc.js';

const NS = 'xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" ' +
  'xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" ' +
  'xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" ' +
  'xmlns:xs="http://www.w3.org/2001/XMLSchema" ' +
  'xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100"';

export const PROFILE = {
  en16931: { name: 'ZUGFeRD 2 · EN 16931 (Comfort)', id: 'urn:cen.eu:en16931:2017' },
  extended: { name: 'ZUGFeRD 2 · Extended', id: 'urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended' }
};

const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const a2 = n => r2(n).toFixed(2);
const a4 = n => { const s = (Math.round(Number(n) * 10000) / 10000).toFixed(4); return s.replace(/0{1,2}$/, ''); }; // min. 2, max. 4 Nachkommastellen
const qty = n => { const s = String(Math.round(Number(n) * 10000) / 10000); return s.includes('.') ? s : s + '.0'; };
const el = (tag, v, attr = '') => (v === '' || v == null) ? '' : `<${tag}${attr}>${x(v)}</${tag}>`;
const dt = (tag, iso) => iso ? `<${tag}><udt:DateTimeString format="102">${ymd(iso)}</udt:DateTimeString></${tag}>` : '';

function adresse(a) {
  // BG-5/BG-8/BG-15: PostcodeCode, LineOne, LineTwo, CityName, CountryID (Reihenfolge laut XSD)
  return '<ram:PostalTradeAddress>' + el('ram:PostcodeCode', a.plz) + el('ram:LineOne', a.strasse) +
    el('ram:LineTwo', a.zusatz) + el('ram:CityName', a.ort) + el('ram:CountryID', a.land || 'DE') + '</ram:PostalTradeAddress>';
}

/**
 * @param b   Beleg (festgeschrieben)
 * @param k   kontext(b) bzw. b.snapshot
 * @param profil "en16931" | "extended"
 * @param db  optional, für Vorgängerbeleg (Rechnungskorrektur BT-25)
 */
export function erzeugeXML(b, k, profil = 'en16931', db = null) {
  const fehler = [], hinweise = [];
  const F = k.firma || {}, K = k.kunde || {}, RA = k.rechnungsadresse || {}, S = k.summen;
  const typ = k.art?.untdid;
  const kat = k.steuerfall?.kategorie || 'S';
  const ext = profil === 'extended';

  // ---------- Prüfungen ----------
  if (!typ) fehler.push(`„${k.art?.name || b.art}“ ist keine Rechnungsart – E-Rechnung nur für Rechnung/Gutschrift.`);
  if (b.status !== 'gebucht' || !b.nr) fehler.push('BT-1 Rechnungsnummer fehlt: Beleg erst festschreiben.');
  if (!F.name) fehler.push('BT-27 Name des Verkäufers fehlt (Einstellungen → Firma).');
  if (!F.strasse || !F.plz || !F.ort) fehler.push('BG-5 Anschrift des Verkäufers unvollständig.');
  if (!F.ustId && !F.steuernr) fehler.push('BT-31/BT-32 USt-IdNr. oder Steuernummer des Verkäufers fehlt.');
  if (!F.email) hinweise.push('BT-34 elektronische Adresse des Verkäufers (E-Mail) fehlt – für XRechnung Pflicht.');
  if (!RA.name) fehler.push('BT-44 Name des Käufers fehlt.');
  if (!RA.ort || !RA.land) fehler.push('BG-8 Anschrift des Käufers unvollständig (Ort/Land).');
  if (!RA.plz || !RA.strasse) hinweise.push('BG-8 Käuferanschrift ohne PLZ oder Straße.');
  if (kat === 'AE') {
    if (!F.ustId) fehler.push('BR-AE-02: § 13b braucht die USt-IdNr. des Verkäufers.');
    if (!K.ustId) fehler.push('BR-AE-02: § 13b braucht die USt-IdNr. des Leistungsempfängers (Kunde → USt-IdNr.).');
  }
  if (!b.leistungVon && !b.leistungBis) hinweise.push('BT-72/BG-14 kein Leistungsdatum/-zeitraum – nach § 14 UStG Pflichtangabe; es wird das Belegdatum verwendet.');
  if (K.gruppeId === 'oeffentlich' && !K.leitwegId) hinweise.push('BT-10 Öffentlicher Auftraggeber ohne Leitweg-ID (Kunde → Finanzen).');
  const code = k.zahlart?.untdid || '58';
  if (code === '58' && !F.iban) fehler.push('BT-84 IBAN des Verkäufers fehlt für Überweisung.');
  if (code === '59') {
    if (!K.iban) fehler.push('BT-91 IBAN des Kunden fehlt für Lastschrift.');
    if (!K.mandat) fehler.push('BT-89 Mandatsreferenz fehlt für Lastschrift.');
    if (!F.glaeubigerId) fehler.push('BT-90 Gläubiger-ID des Verkäufers fehlt für Lastschrift.');
  }

  const zeilen = b.positionen.map((p, i) => ({ p, i })).filter(({ p }) => zaehlt(p));
  if (!zeilen.length) fehler.push('BG-25 keine abrechenbare Position.');
  const einheit = id => byId(k.einheiten, id)?.unece;
  zeilen.forEach(({ p }) => { if (!einheit(p.einheitId)) fehler.push(`BT-130 Einheit „${p.einheitId}“ der Position ${p.nr || p.bezeichnung} hat keinen UN/ECE-Code (Einstellungen → Einheiten).`); });

  // Titel, unter dem eine Position steht → Positionsnotiz (BT-127)
  const titelVon = []; let t = '';
  b.positionen.forEach((p, i) => { if (p.typ === 'titel') t = p.bezeichnung; titelVon[i] = t; });

  // ---------- Positionen (BG-25) ----------
  const lines = zeilen.map(({ p, i }, n) => {
    const st = steuerFuer(p, k.steuerfall?.id, { mwst: k.mwst, firma: k.firma }); // Kategorie S/Z/AE/E + Satz
    const brutto = Number(p.preis) || 0, netto = nettoPreis(p), rab = r2(brutto - netto);
    const note = [titelVon[i] ? 'Titel: ' + titelVon[i] : '', p.flag && p.flag !== 'normal' ? p.flag : ''].filter(Boolean).join(' · ');
    const katL = st.kat;
    return '<ram:IncludedSupplyChainTradeLineItem>' +
      '<ram:AssociatedDocumentLineDocument>' + el('ram:LineID', n + 1) +                       // BT-126
        (note ? `<ram:IncludedNote>${el('ram:Content', note)}</ram:IncludedNote>` : '') +      // BT-127
      '</ram:AssociatedDocumentLineDocument>' +
      '<ram:SpecifiedTradeProduct>' + el('ram:SellerAssignedID', p.nr) +                      // BT-155
        el('ram:Name', p.bezeichnung) + el('ram:Description', p.langtext) +                    // BT-153, BT-154
      '</ram:SpecifiedTradeProduct>' +
      '<ram:SpecifiedLineTradeAgreement>' +
        (rab > 0 ? '<ram:GrossPriceProductTradePrice>' + el('ram:ChargeAmount', a4(brutto)) +   // BT-148
          '<ram:AppliedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>' +
          el('ram:ActualAmount', a4(brutto - netto)) + '</ram:AppliedTradeAllowanceCharge>' +   // BT-147
          '</ram:GrossPriceProductTradePrice>' : '') +
        '<ram:NetPriceProductTradePrice>' + el('ram:ChargeAmount', a4(netto)) + '</ram:NetPriceProductTradePrice>' + // BT-146
      '</ram:SpecifiedLineTradeAgreement>' +
      '<ram:SpecifiedLineTradeDelivery>' + el('ram:BilledQuantity', qty(p.menge), ` unitCode="${x(einheit(p.einheitId) || 'C62')}"`) + '</ram:SpecifiedLineTradeDelivery>' + // BT-129/130
      '<ram:SpecifiedLineTradeSettlement>' +
        '<ram:ApplicableTradeTax>' + el('ram:TypeCode', 'VAT') + el('ram:CategoryCode', katL) +  // BT-151
          el('ram:RateApplicablePercent', a2(st.satz)) + '</ram:ApplicableTradeTax>' +           // BT-152
        '<ram:SpecifiedTradeSettlementLineMonetarySummation>' + el('ram:LineTotalAmount', a2(zeilenSumme(p))) + // BT-131
        '</ram:SpecifiedTradeSettlementLineMonetarySummation>' +
      '</ram:SpecifiedLineTradeSettlement>' +
      '</ram:IncludedSupplyChainTradeLineItem>';
  }).join('');

  // ---------- Kopf: Dokument ----------
  const notizen = [b.kopftext, ...b.positionen.filter(p => p.typ === 'text').map(p => p.bezeichnung), b.fusstext,
    kat !== 'S' ? k.steuerfall?.hinweis : ''].filter(Boolean);
  const doc = '<rsm:ExchangedDocument>' + el('ram:ID', b.nr || 'ENTWURF') +                     // BT-1
    el('ram:TypeCode', typ || '380') +                                                           // BT-3 (380 Rechnung, 384 Korrektur)
    dt('ram:IssueDateTime', b.datum) +                                                           // BT-2
    notizen.map(n => `<ram:IncludedNote>${el('ram:Content', n)}</ram:IncludedNote>`).join('') +   // BT-22
    '</rsm:ExchangedDocument>';

  // ---------- Kopf: Vereinbarung (Verkäufer/Käufer) ----------
  const ap = K.ansprechpartner;
  const verkaeufer = '<ram:SellerTradeParty>' + el('ram:Name', F.name) +                         // BT-27
    (F.hrb ? `<ram:SpecifiedLegalOrganization>${el('ram:ID', F.hrb)}</ram:SpecifiedLegalOrganization>` : '') + // BT-30
    '<ram:DefinedTradeContact>' + el('ram:PersonName', F.geschaeftsfuehrer || F.name) +           // BT-41
      (F.telefon ? `<ram:TelephoneUniversalCommunication>${el('ram:CompleteNumber', F.telefon)}</ram:TelephoneUniversalCommunication>` : '') + // BT-42
      (F.email ? `<ram:EmailURIUniversalCommunication>${el('ram:URIID', F.email)}</ram:EmailURIUniversalCommunication>` : '') +             // BT-43
    '</ram:DefinedTradeContact>' +
    adresse(F) +                                                                                 // BG-5
    (F.email ? `<ram:URIUniversalCommunication>${el('ram:URIID', F.email, ' schemeID="EM"')}</ram:URIUniversalCommunication>` : '') + // BT-34
    (F.ustId ? `<ram:SpecifiedTaxRegistration>${el('ram:ID', F.ustId, ' schemeID="VA"')}</ram:SpecifiedTaxRegistration>` : '') +       // BT-31
    (F.steuernr ? `<ram:SpecifiedTaxRegistration>${el('ram:ID', F.steuernr, ' schemeID="FC"')}</ram:SpecifiedTaxRegistration>` : '') + // BT-32
    '</ram:SellerTradeParty>';

  // EN 16931: Käufer = Rechnungsempfänger (Rechnungsanschrift). Extended: Käufer = Kunde, Rechnungsempfänger separat (InvoiceeTradeParty).
  const kundeAdr = k.kundenadresse || null;
  const abweichend = ext && kundeAdr && (kundeAdr.name !== RA.name || kundeAdr.strasse !== RA.strasse);
  const kaeuferAdr = abweichend ? kundeAdr : RA;
  const kaeufer = '<ram:BuyerTradeParty>' + el('ram:ID', K.nr) + el('ram:Name', kaeuferAdr.name) + // BT-46, BT-44
    (ap ? '<ram:DefinedTradeContact>' + el('ram:PersonName', [ap.vorname, ap.nachname].filter(Boolean).join(' ')) +   // BT-56
      (ap.telefon ? `<ram:TelephoneUniversalCommunication>${el('ram:CompleteNumber', ap.telefon)}</ram:TelephoneUniversalCommunication>` : '') +
      (ap.email ? `<ram:EmailURIUniversalCommunication>${el('ram:URIID', ap.email)}</ram:EmailURIUniversalCommunication>` : '') +
      '</ram:DefinedTradeContact>' : '') +
    adresse(kaeuferAdr) +                                                                         // BG-8
    (K.email ? `<ram:URIUniversalCommunication>${el('ram:URIID', K.email, ' schemeID="EM"')}</ram:URIUniversalCommunication>` : '') + // BT-49
    (K.ustId ? `<ram:SpecifiedTaxRegistration>${el('ram:ID', K.ustId, ' schemeID="VA"')}</ram:SpecifiedTaxRegistration>` : '') +       // BT-48
    '</ram:BuyerTradeParty>';
  if (!K.email) hinweise.push('BT-49 elektronische Adresse des Käufers fehlt – für XRechnung Pflicht.');

  const agreement = '<ram:ApplicableHeaderTradeAgreement>' +
    el('ram:BuyerReference', K.leitwegId || b.bestellnr || '') +                                  // BT-10 (Leitweg-ID)
    verkaeufer + kaeufer +
    (b.bestellnr ? `<ram:BuyerOrderReferencedDocument>${el('ram:IssuerAssignedID', b.bestellnr)}</ram:BuyerOrderReferencedDocument>` : '') + // BT-13
    (k.auftrag?.nr ? `<ram:ContractReferencedDocument>${el('ram:IssuerAssignedID', k.auftrag.nr)}</ram:ContractReferencedDocument>` : '') + // BT-12
    '</ram:ApplicableHeaderTradeAgreement>';

  // ---------- Kopf: Lieferung (Objekt/Leistungsort) ----------
  const LA = k.lieferadresse || k.objektadresse;
  const lieferdatum = b.leistungVon && b.leistungBis ? '' : (b.leistungBis || b.leistungVon || b.datum);
  const delivery = '<ram:ApplicableHeaderTradeDelivery>' +
    (LA ? '<ram:ShipToTradeParty>' + el('ram:Name', LA.name) + adresse(LA) + '</ram:ShipToTradeParty>' : '') + // BG-13 / BT-70, BG-15
    (lieferdatum ? `<ram:ActualDeliverySupplyChainEvent>${dt('ram:OccurrenceDateTime', lieferdatum)}</ram:ActualDeliverySupplyChainEvent>` : '') + // BT-72
    '</ram:ApplicableHeaderTradeDelivery>';

  // ---------- Kopf: Abrechnung ----------
  let means = '<ram:SpecifiedTradeSettlementPaymentMeans>' + el('ram:TypeCode', code) +          // BT-81
    el('ram:Information', k.zahlart?.name);                                                       // BT-82
  if (code === '58') means += '<ram:PayeePartyCreditorFinancialAccount>' + el('ram:IBANID', F.iban) + el('ram:AccountName', F.name) + // BT-84, BT-85
    '</ram:PayeePartyCreditorFinancialAccount>' + (F.bic ? `<ram:PayeeSpecifiedCreditorFinancialInstitution>${el('ram:BICID', F.bic)}</ram:PayeeSpecifiedCreditorFinancialInstitution>` : ''); // BT-86
  if (code === '59') means += `<ram:PayerPartyDebtorFinancialAccount>${el('ram:IBANID', K.iban)}</ram:PayerPartyDebtorFinancialAccount>`; // BT-91
  means += '</ram:SpecifiedTradeSettlementPaymentMeans>';

  const steuern = S.steuern.map(g => {
    const katG = g.kat;
    return '<ram:ApplicableTradeTax>' + el('ram:CalculatedAmount', a2(g.betrag)) + el('ram:TypeCode', 'VAT') + // BT-117
      (katG === 'AE' || katG === 'E' ? el('ram:ExemptionReason', k.steuerfall?.hinweis) : '') +              // BT-120
      el('ram:BasisAmount', a2(g.basis)) + el('ram:CategoryCode', katG) +                                     // BT-116, BT-118
      (katG === 'AE' ? el('ram:ExemptionReasonCode', 'VATEX-EU-AE') : '') +                                   // BT-121
      el('ram:RateApplicablePercent', a2(g.satz)) + '</ram:ApplicableTradeTax>';                              // BT-119
  }).join('');

  const periode = b.leistungVon && b.leistungBis
    ? '<ram:BillingSpecifiedPeriod>' + dt('ram:StartDateTime', b.leistungVon) + dt('ram:EndDateTime', b.leistungBis) + '</ram:BillingSpecifiedPeriod>' : ''; // BG-14

  // Skonto: in Deutschland übliche Kodierung in BT-20 (#SKONTO#TAGE=..#PROZENT=..#), je Stufe eine Zeile
  const sk = (k.zahlung?.skonto || []).map(s => `#SKONTO#TAGE=${s.tage}#PROZENT=${s.proz.toFixed(2)}#`).join('\n');
  const termText = [k.zahlung?.text, sk].filter(Boolean).join('\n') + (sk ? '\n' : '');
  const terms = '<ram:SpecifiedTradePaymentTerms>' + el('ram:Description', termText) +            // BT-20
    dt('ram:DueDateDateTime', k.zahlung?.faellig) +                                               // BT-9
    (code === '59' ? el('ram:DirectDebitMandateID', K.mandat) : '') +                             // BT-89
    '</ram:SpecifiedTradePaymentTerms>';

  const summe = '<ram:SpecifiedTradeSettlementHeaderMonetarySummation>' +
    el('ram:LineTotalAmount', a2(S.netto)) +                                                      // BT-106
    el('ram:ChargeTotalAmount', '0.00') + el('ram:AllowanceTotalAmount', '0.00') +                // BT-108, BT-107
    el('ram:TaxBasisTotalAmount', a2(S.netto)) +                                                  // BT-109
    el('ram:TaxTotalAmount', a2(S.steuer), ' currencyID="EUR"') +                                 // BT-110
    el('ram:GrandTotalAmount', a2(S.brutto)) +                                                    // BT-112
    el('ram:TotalPrepaidAmount', '0.00') +                                                        // BT-113
    el('ram:DuePayableAmount', a2(S.brutto)) +                                                    // BT-115
    '</ram:SpecifiedTradeSettlementHeaderMonetarySummation>';

  let vorg = '';
  if (typ === '384') {
    const v = db && byId(db.belege, b.vorgaengerId);
    if (v?.nr) vorg = `<ram:InvoiceReferencedDocument>${el('ram:IssuerAssignedID', v.nr)}${dt('ram:FormattedIssueDateTime', v.datum).replace(/udt:DateTimeString/g, 'qdt:DateTimeString')}</ram:InvoiceReferencedDocument>`; // BG-3
    else fehler.push('BG-3: Rechnungskorrektur ohne festgeschriebene Ursprungsrechnung (Vorgänger).');
  }

  const invoicee = abweichend ? '<ram:InvoiceeTradeParty>' + el('ram:Name', RA.name) + adresse(RA) + '</ram:InvoiceeTradeParty>' : '';
  const settlement = '<ram:ApplicableHeaderTradeSettlement>' +
    (code === '59' ? el('ram:CreditorReferenceID', F.glaeubigerId) : '') +                       // BT-90
    el('ram:PaymentReference', b.nr) +                                                            // BT-83 Verwendungszweck
    el('ram:InvoiceCurrencyCode', 'EUR') +                                                        // BT-5
    invoicee + means + steuern + periode + terms + summe + vorg +
    '</ram:ApplicableHeaderTradeSettlement>';

  // Summenkontrolle (BR-CO-10/13/15)
  const chk = r2(zeilen.reduce((s, { p }) => s + zeilenSumme(p), 0));
  if (chk !== S.netto) fehler.push(`BR-CO-10 Summe der Zeilen (${chk}) ≠ Nettosumme (${S.netto}).`);

  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<rsm:CrossIndustryInvoice ${NS}>` +
    '<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter>' +
    el('ram:ID', PROFILE[profil].id) + '</ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>' + // BT-24
    doc +
    '<rsm:SupplyChainTradeTransaction>' + lines + agreement + delivery + settlement + '</rsm:SupplyChainTradeTransaction>' +
    '</rsm:CrossIndustryInvoice>';

  return { xml: pretty(xml), fehler: [...new Set(fehler)], hinweise: [...new Set(hinweise)] };
}

/** Einrücken für Lesbarkeit. Es wird nur zwischen Tags umbrochen, Textinhalte bleiben unverändert. */
export function pretty(xml) {
  let d = 0;
  return xml.split(/(?<=>)(?=<)/).map(t => {
    if (t.startsWith('</')) d--;
    const line = '  '.repeat(Math.max(d, 0)) + t;
    if (t.startsWith('<') && !t.startsWith('</') && !t.startsWith('<?') && !t.endsWith('/>') && !t.includes('</')) d++;
    return line;
  }).join('\n');
}
