"""Beantwortet die Anfragen des Browsers.

Start: python3 server.py [Datenordner]    ohne Angabe: beispieldaten
"""
import sys
from contextlib import closing
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.trustedhost import TrustedHostMiddleware

from datenbank import (
    alle_firmen,
    alle_stellen,
    dokument_mit_id,
    dokumente_von,
    setze_firma_position,
    setze_stelle_position,
    verbinde,
    vergiss_positionen,
)

ORDNER = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "beispieldaten"

app = FastAPI(title="Bewerbungs-App")
# Nur Anfragen an diesen Rechner annehmen, nicht über fremde Webadressen, die hierher umleiten
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


class Position(BaseModel):
    """Was der Browser beim Verschieben schicken muss: zwei Zahlen. Alles andere lehnt FastAPI ab."""
    x: float
    y: float


@app.get("/api/firmen")
def zeige_firmen():
    with closing(verbinde(ORDNER)) as db:
        return [dict(firma) for firma in alle_firmen(db)]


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


@app.put("/api/firmen/{firma_id}/position")
def verschiebe_firma(firma_id: int, position: Position):
    with closing(verbinde(ORDNER)) as db:
        if not setze_firma_position(db, firma_id, position.x, position.y):
            raise HTTPException(404, "Diese Firma gibt es nicht.")
    return position


@app.put("/api/stellen/{stelle_id}/position")
def verschiebe_stelle(stelle_id: int, position: Position):
    with closing(verbinde(ORDNER)) as db:
        if not setze_stelle_position(db, stelle_id, position.x, position.y):
            raise HTTPException(404, "Diese Stelle gibt es nicht.")
    return position


@app.delete("/api/positionen", status_code=204)
def ordne_neu():
    with closing(verbinde(ORDNER)) as db:
        vergiss_positionen(db)


# Die Karte selbst. Steht zuletzt, damit die Adressen oben Vorrang haben.
app.mount("/", StaticFiles(directory=Path(__file__).parent / "karte", html=True))


if __name__ == "__main__":
    if not ORDNER.is_dir():
        sys.exit(f"Diesen Ordner gibt es nicht: {ORDNER}")
    uvicorn.run(app, host="127.0.0.1", port=8000)    # 127.0.0.1: nur dieser Rechner
