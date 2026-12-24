// HTTP-Schnittstelle. Bisher eine Aufgabe: POST /api/belege/<id>/festschreiben  {"version":3}
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { verbinde } from './datenbank.js';
import { schreibeFest, BelegFehler } from './festschreiben.js';

/** @param angemeldet Funktion (req) => boolean */
export function erstelleServer(pool, angemeldet) {
  return http.createServer(async (req, res) => {
    const antwort = (status, daten) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(daten)); };
    try {
      const treffer = /^\/api\/belege\/([\w-]{1,32})\/festschreiben$/.exec(req.url);
      if (!treffer) return antwort(404, { fehler: 'Nicht gefunden.' });
      if (req.method !== 'POST') return antwort(405, { fehler: 'Nur POST.' });
      if (!await angemeldet(req)) return antwort(401, { fehler: 'Bitte anmelden.' });
      // JSON als Pflicht verhindert, dass fremde Seiten die Anfrage über ein Formular auslösen.
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return antwort(415, { fehler: 'Nur JSON.' });
      let text = '';
      for await (const teil of req) if ((text += teil).length > 10000) return antwort(413, { fehler: 'Anfrage zu groß.' });
      let version; try { version = JSON.parse(text)?.version; } catch { /* unten abgelehnt */ }
      if (!Number.isInteger(version)) return antwort(400, { fehler: 'Anfrage unvollständig.' });
      antwort(200, await schreibeFest(pool, treffer[1], version));
    } catch (e) {
      if (e instanceof BelegFehler) return antwort(e.status, { fehler: e.message });
      console.error(e);
      if (!res.headersSent) antwort(500, { fehler: 'Festschreiben hat nicht geklappt. Bitte noch einmal versuchen.' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  // Die Anmeldung gibt es noch nicht. Bis dahin lehnt der Server jede Anfrage ab.
  erstelleServer(verbinde(), () => false).listen(port, '127.0.0.1', () => console.log(`T1-Server läuft auf http://localhost:${port} (Anmeldung fehlt noch, Anfragen werden abgelehnt)`));
}
