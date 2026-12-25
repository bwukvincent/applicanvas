# Bewerbungs-App

Lokale Übersicht über Bewerbungen. Angaben liegen in SQLite, PDFs als normale Dateien im Ordner,
ein kleiner FastAPI-Server liefert beides an den Browser. Alle Firmen in `beispieldaten/` sind erfunden.

Benötigt Python ab 3.11.

    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt

    python3 beispiel.py    # Datenbank mit Beispielen füllen
    python3 server.py      # danach http://127.0.0.1:8000 öffnen
    python3 pruefen.py     # fehlende Dateien melden

`server.py` und `pruefen.py` nehmen einen anderen Datenordner als Argument. Echte Daten gehören
in einen Ordner außerhalb dieses Repos.

Die Karte liegt in `karte/`. Sie ordnet Firmen und Stellen selbst an, bis du sie verschiebst.
Die Schrift Archivo steht unter der SIL Open Font License (`karte/fonts/LICENSE.txt`).

Der Code stammt von Claude, die Entscheidungen zum Aufbau von mir.
