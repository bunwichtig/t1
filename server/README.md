# T1-Server: Rechnungsnummern

Der Server vergibt die Nummern beim Festschreiben. Getestet mit MariaDB 10.11 und MySQL 8.0. XAMPP bringt MariaDB 10.4 mit; ob dort alles läuft, zeigt `npm test` (siehe unten).
Noch nicht enthalten: Anmeldung sowie Laden und Speichern der übrigen Daten. Die T1-Seite arbeitet deshalb weiter im Browser.

## Mit XAMPP ausprobieren

1. [Node.js](https://nodejs.org) installieren (LTS). XAMPP bringt es nicht mit.
2. In XAMPP **MySQL** starten. Apache wird nicht gebraucht.
3. Das Repo herunterladen und im Ordner `server` ein Terminal öffnen:

```bash
npm install
npm test
```

`npm test` legt die Datenbank `t1_test` an, schreibt 300 Rechnungen gleichzeitig fest, prüft auf doppelte Nummern und Lücken
und löscht `t1_test` wieder. Am Ende muss `fail 0` stehen.

`npm run einrichten` legt die Datenbank `t1` mit den Demodaten an, danach sichtbar in phpMyAdmin.
Eigene Daten: `npm run einrichten -- pfad/zum/export.json` mit einer Datei aus T1 → Daten → Exportieren.
Liegen in der Datenbank schon Tabellen, wird nichts geändert.

Benutzer, Passwort oder Port weichen ab? `.env.beispiel` als `.env` kopieren und anpassen.

## Auf dem internen Server (für die IT)

- Node.js ab 20.12, MySQL ab 8.0.16 oder MariaDB ab 10.4. Tabellen in InnoDB.
- Eigener Datenbankbenutzer mit Passwort statt `root`. Zum Einrichten braucht er zusätzlich `CREATE`, `REFERENCES` und `TRIGGER`,
  im Betrieb genügen `SELECT, INSERT, UPDATE, DELETE` auf der Datenbank `t1`.
- Meldet MySQL beim Einrichten Fehler 1419 (Binärlog und Trigger), `log_bin_trust_function_creators = 1` setzen oder `sql/schutz.sql` als Administrator einspielen.
- Liegt die Datenbank auf einem anderen Rechner: `DB_TLS=ja`.
- Der Dienst lauscht nur auf `127.0.0.1`; davor gehört ein Webserver mit HTTPS.
- Datensicherung immer mit der ganzen Datenbank. Wird eine ältere Sicherung zurückgespielt, vor dem Weiterarbeiten prüfen,
  welche Rechnungen danach schon verschickt wurden, und den Zähler (`zaehler.stand`) auf die höchste davon anheben. Sonst kämen diese Nummern noch einmal.

## So funktioniert es

`festschreiben.js` erledigt alles in einer Transaktion: Entwurf sperren, Zähler sperren und um eins erhöhen, Beleg einfrieren, speichern.
Gleichzeitige Anfragen warten kurz. Bei einem Fehler gehen Zähler und Beleg gemeinsam zurück.

| Fall | Ergebnis |
|---|---|
| Zwei Leute schreiben gleichzeitig fest | zwei aufeinanderfolgende Nummern |
| Doppelklick oder wiederholte Anfrage | dieselbe Nummer noch einmal, keine zweite Rechnung |
| Entwurf wurde inzwischen geändert | Ablehnung mit Hinweis, keine Nummer |
| Fehler beim Speichern | keine Nummer, keine Lücke |
| Programmfehler oder Änderung von Hand | `UNIQUE` auf `beleg.nr` und die Trigger in `sql/schutz.sql` lehnen ab |
