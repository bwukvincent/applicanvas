# Applicanvas

A local app that shows all your job applications on one large whiteboard: companies, jobs, their status and the documents
that belong to them.

![The board: one card per company, its jobs in the color of their status, and a blue area called "Send this week"](docs/board.png)

I built it because my cover letters were scattered over chats, folders and downloads, and I kept losing track of which
version was the newest and which one I had sent. All companies and people in the pictures and in `sample_data/` are invented.

## What it does

- **Whiteboard:** every company has a card with its jobs. Drag cards wherever you like, zoom and pan. Cards you have never
  moved arrange themselves. Give two companies the same name to put them together.
- **A job unfolds on the board:** click a job, and the board moves there and shows its documents, status and facts in its
  card. Close it, and you are back where you were.
- **Several cards per company:** right-click a card to duplicate it, give the new one a label such as "Rejected" or "Hamburg"
  and drag jobs over. A right-click on the board adds a card for any company.
- **Easy start:** choose the folder with your applications, tidy or not. The app reads which company and job a cover letter
  is for, sorts the resumes by their file names, marks what it only guessed and asks about the rest. The copies end up in one
  folder per company and job. On a Mac you can then put the originals into the Trash, but only those with an identical copy.
- **Refresh:** after you deleted or added PDFs in the folder yourself, one click brings the board up to date, shared documents included. A renamed PDF keeps its ticks and dates.
- **Areas:** draw colored fields such as "Send this week". Cards on an area move along with it.
- **Status with history:** idea, ready to send, sent, interview, offer, rejected or paused. Every change keeps its date, with
  undo and redo.
- **Documents:** drop PDFs onto a job. Several versions stay side by side, the newest first and marked with a star, each with a preview, and you can
  see which one was sent. Grades and other proofs are stored once and ticked for every job that got them.
- **Uploading to a job portal:** choose the PDFs, and the app puts copies of them into one folder and opens it. Umlauts
  and accents in file names are spelled out, because some portals reject them. Afterwards
  "Mark as sent" ticks the documents and sets the status in one step.
- **Trash:** drag a card, a job, an area or a PDF onto the trash can. You can restore it for 30 days.
- **Suggestions from Claude (optional):** Claude reads a posting and fills in the form, you check it and save.
- Light and dark mode.

![A job in dark mode, with its facts, its status and previews of the cover letter and the resume](docs/job.png)

## Getting started

You need Python 3.11 or newer. The app is built for macOS. On Linux everything except opening Finder works, Windows is
not tested.

Download the project. On a Mac, double-click `start.command`. The first start installs what is needed, then the board opens in
its own window with the invented jobs. Closing the window stops the app. `start-in-browser.command` opens the board in your
browser instead, there closing the terminal window stops it. If macOS refuses to open the files, use the terminal instead.

In the terminal, in the project folder, prepare it once:

    python3 -m venv .venv
    .venv/bin/python -m pip install --editable .    # editable: changes to the code count right away
    .venv/bin/python -m applicanvas.seed            # adds the invented jobs

Then start it in its own window:

    .venv/bin/python -m applicanvas.window

Or only start the server and open http://127.0.0.1:8000 in your browser. On Linux this is the simpler way, because the window
needs additional system packages there:

    .venv/bin/python -m applicanvas    # Ctrl+C stops it

## Using it for your own applications

Keep your data in a folder outside this project, so that it can never end up on GitHub by accident:

    mkdir -p ~/my-applications
    echo "~/my-applications" > data-folder.txt

Both start files read it, and Git ignores it. In the terminal, name the folder yourself:

    .venv/bin/python -m applicanvas.window ~/my-applications

The folder contains the database `applications.db`, the PDFs in `applications/Company/Job/`, `shared-documents/`
and `upload/`. The board shows its name at the top. Copy the whole folder to back everything up. Only edit the originals, because every upload replaces the PDFs in `upload/`.

    .venv/bin/python -m applicanvas.check ~/my-applications    # lists all jobs and reports missing files

## Suggestions from Claude (optional)

The app works completely without a language model. If you use the Claude desktop app on a Mac, it can turn a posting into a
suggested job. Quit Claude, run this once, then open Claude again:

    .venv/bin/python -m applicanvas.connect_claude ~/my-applications

This adds the app to Claude's settings and keeps everything else in them. Now paste a posting into a chat and write
"Suggest this job in Applicanvas". A light bulb appears on the board. Nothing is saved until you have checked it.

Claude can read a short list of your jobs and suggest new ones. It cannot change or delete anything. That matters because
language models make mistakes, and because a posting could contain hidden instructions.

## Privacy

- The app runs only on your computer. Other devices cannot reach it, so there is no login.
- It loads nothing from the internet, not even fonts.
- If you connect Claude, these things leave your computer: the posting you paste, and the company, title, link and status of
  every job on your board. The app does not hand over your documents, notes or contacts.

## How it is built

A small FastAPI server delivers the data, the browser draws the board with TypeScript, HTML and CSS, without a framework.
The compiled JavaScript is part of the project, so using the app takes only Python.

The program is the Python package `src/applicanvas/`. Around it are only the files that describe the project.

| In `src/applicanvas/` | Task |
| --- | --- |
| `server.py` | answers the requests of the browser |
| `window.py` | shows the board in a window of its own, with pywebview |
| `database.py` | all SQL |
| `schema.sql`, `migrations/` | the tables and every later change to them, applied at the start |
| `facts.py` | what a job consists of, one set of rules for the form, the server and language models |
| `guess_pdf_kind.py`, `recognize.py` | tell cover letters and resumes apart, by file name, then by text |
| `sorting.py` | suggests which PDF belongs to which job |
| `files.py`, `preview.py`, `mac.py` | store PDFs, draw their first page, open Finder |
| `refresh.py`, `originals.py` | compare the board with the folder, put copied originals into the trash |
| `static/` | the board: everything the browser loads. `static/js/` is compiled from `frontend/`, do not edit it by hand |
| `mcp_server.py`, `connect_claude.py` | the connection to Claude through MCP, the Model Context Protocol |
| `seed.py`, `check.py`, `folder.py` | add sample jobs, find missing files, know where the data lies |

| Next to it | Task |
| --- | --- |
| `frontend/` | the code of the board in TypeScript, one file per task. `main.ts` starts it, `types.ts` describes the data |
| `pyproject.toml` | name, version and the packages it needs |
| `start.command`, `start-in-browser.command` | install and start everything with a double-click |
| `tests/` | checks for the program: `PYTHONPATH=src .venv/bin/python -m unittest discover tests` |
| `sample_data/`, `docs/` | invented jobs, pictures for this page |

To change the board you need Node.js 22 or newer. Prepare it once in the folder `frontend/`:

    npm install

Then let this run while you work. It checks the types and compiles every time you save, reload the page to see the change:

    npm run watch    # npm run build does it once

Some decisions and their reasons:

- **Facts in SQLite, PDFs as normal files.** The documents stay reachable without the app.
- **The status is the latest entry of the history, not a second field.** Two places could contradict each other.
- **Proofs are linked, not copied.** Copies drift apart, and the link still shows what each company received.
- **Which companies lie on an area is not stored.** Their places on the board already tell.
- **Language models only suggest.** Every way in ends in the same form, and a person confirms it.

## What is missing

- Shared documents cannot be removed in the app yet, only by deleting the file and clicking Refresh.
- When you delete a job for good, its PDFs stay in the folder.
- When you rename a company on the board, its folder keeps the old name.

Ideas for later: other language models, also local ones, a list and a column view next to the board, and a search across all
documents.

## Copyright and credits

Copyright (c) 2026 Vincent Laux. All rights reserved. The code is public so that you can read it. Please ask me before you
use, change or share it. The typeface and the symbols below keep their own licenses.

The code was written assisted by AI (Claude). The design decisions are mine.

The Archivo typeface is licensed under the SIL Open Font License (`src/applicanvas/static/fonts/LICENSE.txt`), the symbols are Bootstrap Icons
under the MIT License (`src/applicanvas/static/BOOTSTRAP-ICONS-LICENSE.txt`). PDFs are drawn with pypdfium2.
