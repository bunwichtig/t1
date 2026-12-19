// Rechenkern für Positionen und Belegsummen.
// Gleiche Regeln wie in der ZUGFeRD-XML (EN 16931), damit Anzeige und XML exakt übereinstimmen:
//   Nettoeinzelpreis = runde4(Preis × (1 − Rabatt%))
//   Zeilensumme      = runde2(Menge × Nettoeinzelpreis)
//   Steuer je Gruppe = runde2(Summe Zeilen der Gruppe × Satz)   (BR-CO-17)
import { r2, r4, byId } from './util.js';

export const zaehlt = p => p.typ === 'artikel' && (p.flag || 'normal') === 'normal';

export function nettoPreis(p) { return r4((Number(p.preis) || 0) * (1 - (Number(p.rabatt) || 0) / 100)); }
export function zeilenSumme(p) { return r2((Number(p.menge) || 0) * nettoPreis(p)); }

/** Steuerkategorie (UNCL 5305) und Satz für eine Position */
export function steuerFuer(p, steuerfallId, cfg) {
  if (cfg.firma?.kleinunternehmer || steuerfallId === 'ku19') return { kat: 'E', satz: 0, fall: 'ku19' };
  if (steuerfallId === '13b') return { kat: 'AE', satz: 0, fall: '13b' };
  const satz = Number(byId(cfg.mwst, p.mwstId)?.satz ?? 19);
  return { kat: satz === 0 ? 'Z' : 'S', satz, fall: 'normal' };
}

/** Positionsnummern: mit Titeln "1.1, 1.2 …", sonst "1, 2 …"; Texte ohne Nummer */
export function nummeriere(positionen) {
  const mitTitel = positionen.some(p => p.typ === 'titel');
  let t = 0, n = 0;
  return positionen.map(p => {
    if (p.typ === 'titel') { t++; n = 0; return String(t); }
    if (p.typ !== 'artikel') return '';
    n++; return mitTitel ? `${Math.max(t, 1)}.${n}` : String(n);
  });
}

/**
 * Berechnet einen Beleg.
 * @returns {{zeilen, netto, steuern:[{kat,satz,basis,betrag}], steuer, brutto}}
 *  zeilen[i] = { summe, netto (Einzelpreis), zaehlt, zwischensumme? }
 */
export function berechne(positionen, steuerfallId, cfg) {
  const gruppen = new Map();
  let netto = 0, lauf = 0;
  const zeilen = positionen.map(p => {
    if (p.typ === 'titel') { lauf = 0; return { zaehlt: false }; }
    if (p.typ === 'zwischensumme') { const z = r2(lauf); lauf = 0; return { zaehlt: false, zwischensumme: z }; }
    if (p.typ !== 'artikel') return { zaehlt: false };
    const summe = zeilenSumme(p), z = zaehlt(p);
    if (z) {
      netto = r2(netto + summe); lauf = r2(lauf + summe);
      const st = steuerFuer(p, steuerfallId, cfg), key = st.kat + '|' + st.satz;
      const g = gruppen.get(key) || { kat: st.kat, satz: st.satz, basis: 0 };
      g.basis = r2(g.basis + summe); gruppen.set(key, g);
    }
    return { zaehlt: z, summe, einzel: nettoPreis(p) };
  });
  const steuern = [...gruppen.values()].map(g => ({ ...g, betrag: r2(g.basis * g.satz / 100) }))
    .sort((a, b) => b.satz - a.satz);
  const steuer = r2(steuern.reduce((s, g) => s + g.betrag, 0));
  return { zeilen, netto, steuern, steuer, brutto: r2(netto + steuer) };
}

/** Positionen für eine Belegart filtern (Lieferschein: nur Material, Rechnung: ohne Alternativ/Bedarf) */
export function positionenFuer(belegart, positionen) {
  return positionen.filter(p => {
    if (p.typ !== 'artikel') return !belegart.nurMaterial || p.typ === 'text';
    if (belegart.nurMaterial && p.artId !== 'material') return false;
    if (!belegart.mitOptionen && (p.flag || 'normal') !== 'normal') return false;
    return true;
  });
}

/** Vertragspositionen → Monatsmengen (Menge je Einsatz × Einsätze pro Monat) */
export function monatsPositionen(positionen, cfg) {
  return positionen.map(p => {
    if (p.typ !== 'artikel' || !p.intervallId) return { ...p };
    const iv = byId(cfg.intervalle, p.intervallId);
    const f = iv ? Number(iv.proMonat) : 1;
    const zusatz = iv && iv.id !== 'monatlich' && iv.id !== 'einmalig' ? ` (${String(p.menge).replace('.', ',')} × ${iv.name})` : '';
    return { ...p, menge: r2((Number(p.menge) || 0) * f), langtext: (p.langtext || '') + zusatz };
  });
}

/** Zahlungsbedingung → Fälligkeit, Skontodaten und Drucktext mit Platzhaltern */
export function zahlung(zb, datum, brutto, extra = {}) {
  if (!zb) return { faellig: datum, text: '', skonto: [] };
  const add = (n) => { const d = new Date(datum + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(n || 0)); return d.toISOString().slice(0, 10); };
  const de = iso => iso.split('-').reverse().join('.');
  const f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const faellig = add(zb.tage);
  const skonto = [];
  if (Number(zb.skonto1Proz) > 0) skonto.push({ proz: Number(zb.skonto1Proz), tage: Number(zb.skonto1Tage), datum: add(zb.skonto1Tage), betrag: r2(brutto * zb.skonto1Proz / 100) });
  if (Number(zb.skonto2Proz) > 0) skonto.push({ proz: Number(zb.skonto2Proz), tage: Number(zb.skonto2Tage), datum: add(zb.skonto2Tage), betrag: r2(brutto * zb.skonto2Proz / 100) });
  const map = {
    FAELLIG: de(faellig), TAGE: String(zb.tage), BETRAG: f.format(brutto) + ' €',
    SKONTO1: skonto[0] ? f.format(skonto[0].proz) : '', SKONTO1_DATUM: skonto[0] ? de(skonto[0].datum) : '', SKONTO1_BETRAG: skonto[0] ? f.format(skonto[0].betrag) + ' €' : '',
    SKONTO2: skonto[1] ? f.format(skonto[1].proz) : '', SKONTO2_DATUM: skonto[1] ? de(skonto[1].datum) : '', SKONTO2_BETRAG: skonto[1] ? f.format(skonto[1].betrag) + ' €' : '',
    IBAN: extra.iban || '', MANDAT: extra.mandat || ''
  };
  const text = (zb.text || '').replace(/\{(\w+)\}/g, (m, k) => map[k] ?? m);
  return { faellig, text, skonto };
}
