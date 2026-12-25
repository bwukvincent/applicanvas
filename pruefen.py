"""Zeigt alle Stellen und meldet Dokumente, deren Datei nicht mehr da ist."""
import sys
from pathlib import Path

from datenbank import alle_stellen, dokumente_von, verbinde

ordner = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "beispieldaten"
if not ordner.is_dir():
    sys.exit(f"Diesen Ordner gibt es nicht: {ordner}")

db = verbinde(ordner)
for stelle in alle_stellen(db):
    print(f"\n{stelle['firma']}: {stelle['titel']} ({stelle['status']})")
    print(f"  Info: {stelle['firma_info']}")
    for dokument in dokumente_von(db, stelle["id"]):
        zustand = "ok   " if (ordner / dokument["pfad"]).is_file() else "FEHLT"
        print(f"  {zustand}  {dokument['pfad']}")
db.close()
