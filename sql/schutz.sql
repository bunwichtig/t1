-- Schutz festgeschriebener Belege direkt in der Datenbank. Nach schema.sql einspielen.
-- Gilt auch, wenn ein Programmfehler oder jemand von Hand (phpMyAdmin) etwas ändern will.
-- Manche Hoster erlauben keine Trigger. Dann trägt weiter der UNIQUE-Index; nur dieser Zusatzschutz fehlt.
DELIMITER //

-- Erlaubt bleiben nach dem Festschreiben nur: bezahlt, gebucht -> storniert, geaendert, version.
CREATE TRIGGER beleg_fest BEFORE UPDATE ON beleg FOR EACH ROW
BEGIN
  IF OLD.status <> 'entwurf' AND NOT (
       NEW.id <=> OLD.id AND NEW.art <=> OLD.art AND NEW.nr <=> OLD.nr AND NEW.datum <=> OLD.datum
   AND NEW.auftrag_id <=> OLD.auftrag_id AND NEW.objekt_id <=> OLD.objekt_id AND NEW.kunde_id <=> OLD.kunde_id
   AND NEW.titel <=> OLD.titel AND NEW.bestellnr <=> OLD.bestellnr AND NEW.leistung_von <=> OLD.leistung_von AND NEW.leistung_bis <=> OLD.leistung_bis
   AND NEW.steuerfall_id <=> OLD.steuerfall_id AND NEW.zahlungsbedingung_id <=> OLD.zahlungsbedingung_id
   AND NEW.kopftext <=> OLD.kopftext AND NEW.fusstext <=> OLD.fusstext AND NEW.vorgaenger_id <=> OLD.vorgaenger_id
   AND NEW.snapshot <=> OLD.snapshot AND NEW.netto <=> OLD.netto AND NEW.steuer <=> OLD.steuer AND NEW.brutto <=> OLD.brutto
   AND NEW.erstellt <=> OLD.erstellt AND NEW.gebucht <=> OLD.gebucht
   AND (NEW.status = OLD.status OR (OLD.status = 'gebucht' AND NEW.status = 'storniert'))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Der Beleg ist festgeschrieben und kann nicht geaendert werden.';
  END IF;
END//

CREATE TRIGGER beleg_loeschen BEFORE DELETE ON beleg FOR EACH ROW
BEGIN
  IF OLD.status <> 'entwurf' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ein festgeschriebener Beleg kann nur storniert werden.';
  END IF;
END//

CREATE TRIGGER position_neu BEFORE INSERT ON `position` FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM beleg WHERE id = NEW.beleg_id AND status <> 'entwurf') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Der Beleg ist festgeschrieben und kann nicht geaendert werden.';
  END IF;
END//

CREATE TRIGGER position_aendern BEFORE UPDATE ON `position` FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM beleg WHERE id IN (OLD.beleg_id, NEW.beleg_id) AND status <> 'entwurf') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Der Beleg ist festgeschrieben und kann nicht geaendert werden.';
  END IF;
END//

CREATE TRIGGER position_loeschen BEFORE DELETE ON `position` FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM beleg WHERE id = OLD.beleg_id AND status <> 'entwurf') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Der Beleg ist festgeschrieben und kann nicht geaendert werden.';
  END IF;
END//

-- Zähler laufen nur vorwärts, sonst kämen alte Nummern noch einmal.
CREATE TRIGGER zaehler_vorwaerts BEFORE UPDATE ON zaehler FOR EACH ROW
BEGIN
  IF NEW.stand < OLD.stand OR NEW.schluessel <> OLD.schluessel THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ein Zaehler darf nicht zurueckgesetzt werden.';
  END IF;
END//

CREATE TRIGGER zaehler_loeschen BEFORE DELETE ON zaehler FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ein Zaehler darf nicht geloescht werden.';
END//

DELIMITER ;
