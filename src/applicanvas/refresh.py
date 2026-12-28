"""Brings the board up to date after you changed the folder in Finder. Only runs when you ask for it.

Nothing is deleted for good: a document whose file is gone goes into the trash of the app.
Only a shared document that no job lists disappears together with its file.
"""
from pathlib import PurePosixPath
from unicodedata import normalize

from applicanvas.database import add_document, add_shared_document, all_shared_documents, delete_unused_shared_document, trash_document
from applicanvas.preview import beginning
from applicanvas.recognize import kind_of


class FolderEmpty(Exception):
    """All files are gone at once. Then the folder was probably moved or is not connected, and the board stays as it is."""


def refresh(db, folder, today):
    """Returns lists of paths: "added", "removed", "unclear" could not be recognized and were not added, and "missing" are
    shared documents without a file that a job still lists as sent. Those entries stay, they are part of what you sent.
    """
    rows = db.execute("SELECT id, job_id, path, deleted_on FROM document").fetchall()
    active = [row for row in rows if row["deleted_on"] is None]
    removed = [row for row in active if not (folder / row["path"]).is_file()]
    if removed and len(removed) == len(active):
        raise FolderEmpty
    shared = all_shared_documents(db)
    lost = [row for row in shared if not (folder / row["path"]).is_file()]
    for row in removed:
        trash_document(db, row["id"], today)

    known = {normalize("NFC", row["path"]) for row in rows}    # also what is in the trash, or a deleted PDF would come back
    job_of = {PurePosixPath(row["path"]).parent.as_posix(): row["job_id"] for row in rows}
    trashed_jobs = {row["id"] for row in db.execute("SELECT id FROM job WHERE deleted_on IS NOT NULL")}
    added, unclear = [], []
    for place, job_id in job_of.items():
        if job_id in trashed_jobs:
            continue
        for file, path in new_pdfs(folder, place, known):
            kind = recognized(file)
            if kind == "unknown":
                unclear.append(path)
            else:
                add_document(db, job_id, kind, path, today)
                added.append(path)

    missing = [row["path"] for row in lost if not delete_unused_shared_document(db, row["id"])]
    for _, path in new_pdfs(folder, "shared-documents", {normalize("NFC", row["path"]) for row in shared}):
        add_shared_document(db, path, today)
        added.append(path)
    gone = [row["path"] for row in [*removed, *lost] if row["path"] not in missing]
    return {"added": added, "removed": gone, "unclear": unclear, "missing": missing}


def new_pdfs(folder, place, known):
    """The PDFs in this subfolder that are not known yet, oldest first, so that the newest one counts as the newest version."""
    if not (folder / place).is_dir():
        return []
    files = [file for file in (folder / place).iterdir() if file.suffix.lower() == ".pdf" and not file.name.startswith(".") and file.is_file()]
    files.sort(key=lambda file: file.stat().st_mtime)
    return [(file, f"{place}/{file.name}") for file in files if normalize("NFC", f"{place}/{file.name}") not in known]


def recognized(file):
    try:
        data = file.read_bytes()
        return kind_of(file.name, lambda: beginning(data)) if data.startswith(b"%PDF-") else "unknown"
    except OSError:
        return "unknown"
