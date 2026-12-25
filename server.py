"""Beantwortet die Anfragen des Browsers.

Start: python3 server.py [Datenordner]    ohne Angabe: beispieldaten
"""
import sys
from contextlib import closing
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

from datenbank import alle_stellen, dokument_mit_id, dokumente_von, verbinde

ORDNER = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "beispieldaten"

app = FastAPI(title="Bewerbungs-App")


@app.get("/api/stellen")
def zeige_stellen():
    """Alle Stellen, jede mit ihren Dokumenten."""
    with closing(verbinde(ORDNER)) as db:
        return [
            {**dict(stelle), "dokumente": [dict(d) for d in dokumente_von(db, stelle["id"])]}
            for stelle in alle_stellen(db)
        ]


@app.get("/dokumente/{dokument_id}")
def zeige_dokument(dokument_id: int):
    """Die PDF zu einer Dokument-ID. Der Pfad kommt aus der Datenbank, nie aus der Adresse."""
    with closing(verbinde(ORDNER)) as db:
        dokument = dokument_mit_id(db, dokument_id)
    if dokument is None:
        raise HTTPException(404, "Dieses Dokument gibt es nicht.")
    datei = ORDNER / dokument["pfad"]
    if not datei.is_file():
        raise HTTPException(404, f"Die Datei fehlt im Ordner: {dokument['pfad']}")
    return FileResponse(datei, content_disposition_type="inline")    # anzeigen statt herunterladen


if __name__ == "__main__":
    if not ORDNER.is_dir():
        sys.exit(f"Diesen Ordner gibt es nicht: {ORDNER}")
    uvicorn.run(app, host="127.0.0.1", port=8000)    # 127.0.0.1: nur dieser Rechner
