"""Füllt die Datenbank mit erfundenen Stellen. Einmal ausführen genügt."""
from pathlib import Path

from datenbank import alle_stellen, neue_firma, neue_stelle, neues_dokument, verbinde

ORDNER = Path(__file__).parent / "beispieldaten"

FIRMEN = [
    ("Nordlicht Robotik", "Höchstens zwei Bewerbungen gleichzeitig."),
    ("Kranich Energie", "Antwortet meist innerhalb von zwei Wochen."),
    ("Findling Software", "Kleines Team, Gespräch direkt mit der Entwicklung."),
    ("Möwe Medizintechnik", "Sucht laufend, keine feste Frist."),
    ("Distelwerk", "Familienbetrieb, Bewerbung nur per Mail."),
]

STELLEN = [
    ("Nordlicht Robotik", "Praktikum KI-Assistenten", "Hamburg", "2027-03-01", "bereit", "nordlicht-robotik"),
    ("Nordlicht Robotik", "Praktikum Datenanalyse", "Hamburg", "2027-04-01", "idee", None),
    ("Kranich Energie", "Praktikum Automatisierung", "Ulm", "2027-03-15", "raus", "kranich-energie"),
    ("Findling Software", "Praktikum Produktmanagement", "Mainz", "2027-03-01", "gespraech", None),
    ("Findling Software", "Praktikum Webentwicklung", "Mainz", "2027-04-01", "idee", None),
    ("Möwe Medizintechnik", "Praktikum KI in der Bildanalyse", "Kiel", "2027-03-01", "raus", None),
    ("Distelwerk", "Praktikum Digitalisierung", "Fulda", "2027-04-01", "absage", None),
]

db = verbinde(ORDNER)
if alle_stellen(db):
    print("Die Beispieldaten sind schon da.")
else:
    with db:    # ganz oder gar nicht: bei einem Fehler wird nichts gespeichert
        firma_ids = {name: neue_firma(db, name, info) for name, info in FIRMEN}
        for firma, titel, ort, beginn, status, unterordner in STELLEN:
            stelle_id = neue_stelle(db, firma_ids[firma], titel, ort, beginn, status)
            if unterordner:
                neues_dokument(db, stelle_id, "anschreiben", f"{unterordner}/Anschreiben.pdf")
                neues_dokument(db, stelle_id, "lebenslauf", f"{unterordner}/Lebenslauf.pdf")
    print(f"{len(STELLEN)} erfundene Stellen angelegt.")
db.close()
