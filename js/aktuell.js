// Neue Version sofort zeigen: GitHub Pages lässt Browser Dateien 10 Minuten lang ungeprüft aus dem Zwischenspeicher nehmen.
// Beim Start fragt T1 jede geladene Datei beim Server nach (unverändert = nur eine kurze 304-Antwort) und lädt einmal neu, falls sich etwas geändert hat.

const WORKER = ['js/simulation-worker.js', 'js/simulation.js']; // werden erst später geladen
const SPERRE = 't1:neu-geladen';

const stand = async (url, cache) => {
  const r = await fetch(url, { cache });
  await r.arrayBuffer(); // erst ganz gelesen landet die Antwort im Zwischenspeicher
  return r.ok ? r.headers.get('etag') || r.headers.get('last-modified') : null;
};

/** Vergleicht Zwischenspeicher und Server; darf(): false, solange Eingaben verloren gingen */
export async function aktuellHalten(darf) {
  try {
    const eigene = performance.getEntriesByType('resource').map(e => e.name)
      .filter(u => u.startsWith(location.origin) && /\.(js|css)$/.test(new URL(u).pathname));
    const urls = new Set([location.href.split('#')[0], ...eigene, ...WORKER.map(p => new URL(p, document.baseURI).href)]);
    const neu = await Promise.all([...urls].map(async u => {
      const alt = await stand(u, 'force-cache'), jetzt = await stand(u, 'no-cache');
      return !!alt && !!jetzt && alt !== jetzt;
    }));
    // Höchstens einmal pro Minute, damit nie eine Schleife entsteht
    if (!neu.includes(true) || !darf() || Date.now() - Number(sessionStorage.getItem(SPERRE) || 0) < 60000) return;
    sessionStorage.setItem(SPERRE, Date.now());
    location.reload();
  } catch { /* offline: mit dem vorhandenen Stand weiterarbeiten */ }
}
