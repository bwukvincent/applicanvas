"""Alles, was mit der Datenbank spricht, steht in dieser Datei."""
import sqlite3
from pathlib import Path

SCHEMA = Path(__file__).parent / "schema.sql"


def verbinde(datenordner):
    """Öffnet die Datenbank im Datenordner und legt fehlende Tabellen an."""
    db = sqlite3.connect(Path(datenordner) / "bewerbungen.db")
    db.row_factory = sqlite3.Row              # Spalten mit Namen: zeile["firma"] statt zeile[1]
    db.execute("PRAGMA foreign_keys = ON")    # SQLite prüft Fremdschlüssel sonst nicht
    db.executescript(SCHEMA.read_text(encoding="utf-8"))
    return db


def neue_firma(db, name, info):
    zeile = db.execute("INSERT INTO firma (name, info) VALUES (?, ?)", (name, info))
    return zeile.lastrowid


def neue_stelle(db, firma_id, titel, ort, beginn, status):
    zeile = db.execute(
        "INSERT INTO stelle (firma_id, titel, ort, beginn, status) VALUES (?, ?, ?, ?, ?)",
        (firma_id, titel, ort, beginn, status),
    )
    return zeile.lastrowid


def neues_dokument(db, stelle_id, art, pfad):
    db.execute(
        "INSERT INTO dokument (stelle_id, art, pfad) VALUES (?, ?, ?)",
        (stelle_id, art, pfad),
    )


def alle_stellen(db):
    """Jede Stelle, ergänzt um Name und Info ihrer Firma."""
    return db.execute(
        """
        SELECT stelle.*, firma.name AS firma, firma.info AS firma_info
        FROM stelle
        JOIN firma ON firma.id = stelle.firma_id
        ORDER BY firma.name, stelle.beginn
        """
    ).fetchall()


def dokumente_von(db, stelle_id):
    return db.execute(
        "SELECT * FROM dokument WHERE stelle_id = ? ORDER BY art", (stelle_id,)
    ).fetchall()


def dokument_mit_id(db, dokument_id):
    return db.execute("SELECT * FROM dokument WHERE id = ?", (dokument_id,)).fetchone()
