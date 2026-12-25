# Application Map

A local app that shows job applications as a map: companies, jobs, status history and the documents
that belong to them. Facts are stored in SQLite, PDFs stay normal files in a folder, and a small
FastAPI server delivers both to the browser. All companies in `sample_data/` are invented.

Requires Python 3.11 or newer.

    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt

    python3 seed.py      # fill the database with sample jobs
    python3 server.py    # then open http://127.0.0.1:8000
    python3 check.py     # report missing files

`server.py` and `check.py` accept another data folder as an argument. Keep real applications in a
folder outside this repo. PDFs you drop onto a job are copied into that folder.

The map lives in `map/`. It arranges companies and jobs by itself until you move them.
The Archivo typeface is licensed under the SIL Open Font License (`map/fonts/LICENSE.txt`).

The code was written by Claude. The design decisions are mine.
