-- T1 – Datenmodell für MySQL/MariaDB (Entwurf, passt 1:1 zu den JSON-Dateien in data/)
-- Konfigurationslisten (Artikelgruppen, Objektarten, …) liegen in einer generischen Tabelle cfg_liste,
-- damit neue Listen ohne Schemaänderung möglich sind. Beträge DECIMAL, nie FLOAT.
SET NAMES utf8mb4;

CREATE TABLE cfg_liste (            -- z. B. liste='objektarten', schluessel='buero', daten={"name":"Büro"}
  liste      VARCHAR(40)  NOT NULL,
  schluessel VARCHAR(40)  NOT NULL,
  sortierung INT          NOT NULL DEFAULT 0,
  daten      JSON         NOT NULL,
  PRIMARY KEY (liste, schluessel)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE firma (id TINYINT PRIMARY KEY DEFAULT 1, daten JSON NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Nummernkreise: schluessel 'RE|2026'. Nur server/festschreiben.js zählt hoch. Beim Speichern der Einstellungen nie
-- mitschreiben, sonst setzt ein alter Stand aus dem Browser den Zähler zurück.
CREATE TABLE zaehler (
  schluessel VARCHAR(40) PRIMARY KEY,
  stand      INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE kunde (
  id VARCHAR(32) PRIMARY KEY, nr VARCHAR(20) NOT NULL UNIQUE,
  typ ENUM('firma','privat') NOT NULL DEFAULT 'firma', anrede_id VARCHAR(40), firma VARCHAR(200), vorname VARCHAR(100), nachname VARCHAR(100), zusatz VARCHAR(200),
  strasse VARCHAR(200), plz VARCHAR(10), ort VARCHAR(100), land CHAR(2) NOT NULL DEFAULT 'DE',
  telefon VARCHAR(50), email VARCHAR(200), web VARCHAR(200),
  ust_id VARCHAR(20), steuernr VARCHAR(30), gruppe_id VARCHAR(40), rabatt DECIMAL(5,2) DEFAULT 0, preisliste_id VARCHAR(40),
  status ENUM('aktiv','gesperrt') NOT NULL DEFAULT 'aktiv', notizen TEXT,
  -- Finanzdaten
  kontoinhaber VARCHAR(200), iban VARCHAR(34), bic VARCHAR(11), bank VARCHAR(100),
  sepa_mandat_ref VARCHAR(35), sepa_mandat_datum DATE, sepa_art ENUM('CORE','B2B'),
  zahlungsbedingung_id VARCHAR(40), kreditlimit DECIMAL(12,2), debitor_konto VARCHAR(20), leitweg_id VARCHAR(50),
  geaendert DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE ansprechpartner (
  id VARCHAR(32) PRIMARY KEY, kunde_id VARCHAR(32) NOT NULL, sortierung INT NOT NULL DEFAULT 0,
  anrede_id VARCHAR(40), vorname VARCHAR(100), nachname VARCHAR(100), funktion_id VARCHAR(40), abteilung VARCHAR(100),
  telefon VARCHAR(50), mobil VARCHAR(50), email VARCHAR(200), geburtstag DATE, haupt BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (kunde_id) REFERENCES kunde(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE objekt (
  id VARCHAR(32) PRIMARY KEY, nr VARCHAR(20) NOT NULL UNIQUE, kunde_id VARCHAR(32) NOT NULL,
  bezeichnung VARCHAR(200) NOT NULL, gruppe_id VARCHAR(40), objektart_id VARCHAR(40), filiale_id VARCHAR(40), status VARCHAR(20), flaeche DECIMAL(10,2),
  zugang VARCHAR(300), notizen TEXT, steuerfall_id VARCHAR(40), zahlungsbedingung_id VARCHAR(40),
  leistungsgruppen JSON, marker JSON,   -- ["glas", …] Schlüssel aus artikelgruppen · ["Schlüsselkunde", …] frei
  objektadresse JSON NOT NULL, rechnungsadresse JSON NOT NULL, lieferadresse JSON NOT NULL,  -- {abweichend,name,zusatz,strasse,plz,ort,land}
  geaendert DATETIME,
  FOREIGN KEY (kunde_id) REFERENCES kunde(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE objekt_kontakt (
  id VARCHAR(32) PRIMARY KEY, objekt_id VARCHAR(32) NOT NULL, datum DATE NOT NULL, art_id VARCHAR(40), notiz TEXT, wieder DATE,
  FOREIGN KEY (objekt_id) REFERENCES objekt(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE ansprechpartner_objekt (
  ansprechpartner_id VARCHAR(32), objekt_id VARCHAR(32), PRIMARY KEY (ansprechpartner_id, objekt_id),
  FOREIGN KEY (ansprechpartner_id) REFERENCES ansprechpartner(id) ON DELETE CASCADE,
  FOREIGN KEY (objekt_id) REFERENCES objekt(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE artikel (
  id VARCHAR(32) PRIMARY KEY, nr VARCHAR(30) NOT NULL UNIQUE, bezeichnung VARCHAR(200) NOT NULL, langtext TEXT,
  art_id VARCHAR(40) NOT NULL, gruppe_id VARCHAR(40), einheit_id VARCHAR(40), ek DECIMAL(12,4), vk DECIMAL(12,4), mwst_id VARCHAR(10),
  lieferant VARCHAR(200), lieferant_art_nr VARCHAR(50), minuten DECIMAL(8,2), bestand DECIMAL(12,3), ean VARCHAR(14), aktiv BOOLEAN DEFAULT TRUE,
  geaendert DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE auftrag (
  id VARCHAR(32) PRIMARY KEY, nr VARCHAR(30) NOT NULL UNIQUE, objekt_id VARCHAR(32) NOT NULL, titel VARCHAR(200),
  art ENUM('einzel','vertrag') NOT NULL, status_id VARCHAR(40), datum DATE, von DATE, bis DATE, bestellnr VARCHAR(50),
  steuerfall_id VARCHAR(40), zahlungsbedingung_id VARCHAR(40), notiz TEXT, geaendert DATETIME,
  FOREIGN KEY (objekt_id) REFERENCES objekt(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE beleg (
  id VARCHAR(32) PRIMARY KEY, art VARCHAR(5) NOT NULL, nr VARCHAR(40) UNIQUE,      -- nr NULL solange Entwurf; UNIQUE verhindert doppelte Nummern
  status ENUM('entwurf','gebucht','storniert') NOT NULL DEFAULT 'entwurf',
  datum DATE NOT NULL, auftrag_id VARCHAR(32), objekt_id VARCHAR(32), kunde_id VARCHAR(32),
  titel VARCHAR(200), bestellnr VARCHAR(50), leistung_von DATE, leistung_bis DATE,
  steuerfall_id VARCHAR(40), zahlungsbedingung_id VARCHAR(40), kopftext TEXT, fusstext TEXT,
  vorgaenger_id VARCHAR(32), bezahlt DATE,
  snapshot JSON,                     -- beim Festschreiben eingefroren (Adressen, Firma, Summen) – GoBD
  netto DECIMAL(12,2), steuer DECIMAL(12,2), brutto DECIMAL(12,2),  -- aus snapshot, für Auswertungen
  erstellt DATETIME, gebucht DATETIME, geaendert DATETIME,
  version INT NOT NULL DEFAULT 1,    -- bei jedem Speichern +1; so wird kein veralteter Entwurf festgeschrieben
  CHECK ((status = 'entwurf') = (nr IS NULL)),  -- Entwurf ohne Nummer, alles andere mit Nummer
  FOREIGN KEY (auftrag_id) REFERENCES auftrag(id), FOREIGN KEY (objekt_id) REFERENCES objekt(id), FOREIGN KEY (kunde_id) REFERENCES kunde(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Positionen für Aufträge UND Belege (genau eine der beiden FK gesetzt)
CREATE TABLE `position` (  -- in Backticks, weil MySQL eine Funktion POSITION() kennt
  id VARCHAR(32) PRIMARY KEY, auftrag_id VARCHAR(32), beleg_id VARCHAR(32), sortierung INT NOT NULL,
  typ ENUM('artikel','text','titel','zwischensumme') NOT NULL,
  artikel_id VARCHAR(32), nr VARCHAR(30), bezeichnung VARCHAR(500), langtext TEXT,
  menge DECIMAL(12,4), einheit_id VARCHAR(40), preis DECIMAL(12,4), rabatt DECIMAL(5,2) DEFAULT 0, mwst_id VARCHAR(10),
  art_id VARCHAR(40), flag ENUM('normal','alternativ','bedarf') DEFAULT 'normal', intervall_id VARCHAR(40),
  gruppe_id VARCHAR(40), plan JSON,     -- Monatsplan, nur Vertragspositionen: Aufbau siehe js/plan.js
  FOREIGN KEY (auftrag_id) REFERENCES auftrag(id) ON DELETE CASCADE,
  FOREIGN KEY (beleg_id) REFERENCES beleg(id) ON DELETE CASCADE,
  CHECK ((auftrag_id IS NULL) <> (beleg_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
