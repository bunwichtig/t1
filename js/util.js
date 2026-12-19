// Kleine Helfer, ohne DOM-Abhängigkeit (auch in Node nutzbar)

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = (p = 'x') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const clone = o => JSON.parse(JSON.stringify(o));

// Kaufmännisch runden (Halbe weg von 0), robust gegen 1.005-Fehler
export const round = (n, d = 2) => {
  const f = 10 ** d, x = Number(n) || 0;
  return Math.sign(x) * Math.round((Math.abs(x) * f) + 1e-9) / f;
};
export const r2 = n => round(n, 2);
export const r4 = n => round(n, 4);

const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfx = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });
export const eur = n => nf2.format(Number(n) || 0) + ' €';
export const num2 = n => nf2.format(Number(n) || 0);
export const num = n => (n === null || n === undefined || n === '') ? '' : nfx.format(Number(n));

// Datumswerte immer als ISO-String YYYY-MM-DD speichern
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const dDE = iso => iso ? iso.slice(0, 10).split('-').reverse().join('.') : '';
export const addDays = (iso, n) => {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(n || 0));
  return d.toISOString().slice(0, 10);
};
export const monthEnd = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export const ymd = iso => (iso || '').replace(/-/g, ''); // für ZUGFeRD format="102"

// Pfadzugriff "finanzen.iban"
export const getP = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
export const setP = (o, p, v) => {
  const ks = p.split('.'); let a = o;
  ks.slice(0, -1).forEach(k => { if (a[k] == null || typeof a[k] !== 'object') a[k] = {}; a = a[k]; });
  a[ks[ks.length - 1]] = v;
};

export const byId = (list, id) => (list || []).find(x => x.id === id);
export const nameOf = (list, id, fb = '') => byId(list, id)?.name ?? fb;
