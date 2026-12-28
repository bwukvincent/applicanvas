"""Brings the board up to date after you changed the folder in Finder. Only runs when you ask for it.

Nothing is deleted for good: a document whose file is gone goes into the trash of the app.
"""
from pathlib import PurePosixPath
from unicodedata import normalize

from applicanvas.database import add_document, trash_document
from applicanvas.preview import beginning
from applicanvas.recognize import kind_of


class FolderEmpty(Exception):
    """All files are gone at once. Then the folder was probably moved or is not connected, and the board stays as it is."""


def refresh(db, folder, today):
    """Returns {"added", "removed", "unclear"} with the paths. Unclear files could not be recognized and were not added."""
    rows = db.execute("SELECT id, job_id, path, deleted_on FROM document").fetchall()
    active = [row for row in rows if row["deleted_on"] is None]
    removed = [row for row in active if not (folder / row["path"]).is_file()]
    if removed and len(removed) == len(active):
        raise FolderEmpty
    for row in removed:
        trash_document(db, row["id"], today)

    known = {normalize("NFC", row["path"]) for row in rows}    # also what is in the trash, or a deleted PDF would come back
    job_of = {PurePosixPath(row["path"]).parent.as_posix(): row["job_id"] for row in rows}
    trashed_jobs = {row["id"] for row in db.execute("SELECT id FROM job WHERE deleted_on IS NOT NULL")}
    added, unclear = [], []
    for place, job_id in job_of.items():
        if job_id in trashed_jobs or not (folder / place).is_dir():
            continue
        new = [file for file in (folder / place).iterdir() if file.suffix.lower() == ".pdf" and not file.name.startswith(".")]
        for file in sorted(new, key=lambda file: file.stat().st_mtime):    # the newest last, so it counts as the newest version
            path = f"{place}/{file.name}"
            if normalize("NFC", path) in known or not file.is_file():
                continue
            kind = recognized(file)
            if kind == "unknown":
                unclear.append(path)
            else:
                add_document(db, job_id, kind, path, today)
                added.append(path)
    return {"added": added, "removed": [row["path"] for row in removed], "unclear": unclear}


def recognized(file):
    try:
        data = file.read_bytes()
        return kind_of(file.name, lambda: beginning(data)) if data.startswith(b"%PDF-") else "unknown"
    except OSError:
        return "unknown"
