# Application Map

A local app that shows job applications on a whiteboard: companies, jobs, status history and the documents
that belong to them. Facts are stored in SQLite, PDFs stay normal files in a folder, and a small
FastAPI server delivers both to the browser. All companies in `sample_data/` are invented.

The first page of every PDF is drawn as a preview with pypdfium2.

Requires Python 3.11 or newer.

    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt

    python3 seed.py      # fill the database with sample jobs
    python3 server.py    # then open http://127.0.0.1:8000
    python3 check.py     # report missing files

`server.py` and `check.py` accept another data folder as an argument. Keep real applications in a
folder outside this repo. PDFs you drop onto a job are copied into that folder. Documents for many jobs, such as
grades, are stored once under "Shared documents" and ticked for every job that got them.

"Prepare upload" copies the PDFs you choose for a job portal into the folder `upload/` inside the data folder and opens it
in Finder. Every upload replaces the PDFs of the one before. Outside macOS the folder is filled but not opened.
Afterwards "Mark as sent" ticks the documents and sets the status, all at once.

The whiteboard lives in `map/`. Every company is a frame with its jobs inside. The frames arrange themselves until
you move them. Behind them you can draw colored areas with a title, such as "Send this week".
The Archivo typeface is licensed under the SIL Open Font License (`map/fonts/LICENSE.txt`), the symbols are Bootstrap Icons under the MIT License.

## Suggestions from Claude (optional)

The app works without any language model. If you use the Claude desktop app, it can read a posting for you and suggest the
job. You check every suggestion on the board before it is saved. Quit Claude, run this once inside the `.venv`, then open
Claude again:

    python3 connect_claude.py /path/to/your/data-folder

It adds `mcp_server.py` to `claude_desktop_config.json` and keeps your other settings. This script is for macOS.

What leaves your computer: the posting you paste, and for every job on your board the company, title, link and status.
Your documents, notes and contacts are never sent. Claude can suggest jobs, but not change or delete anything.

## About

The code was written by Claude. The design decisions are mine.
