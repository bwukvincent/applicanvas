"""Brings the board up to date after you changed the folder in Finder. Only runs when you ask for it.

A renamed file is recognized by its content, so its entry stays with all ticks and dates.
Nothing is deleted for good: a document whose file is gone goes into the trash of the app.
Only a shared document that no job lists disappears together with its file.
"""
from hashlib import file_digest
from pathlib import PurePosixPath
from unicodedata import normalize

from applicanvas.database import (
    add_document,
    add_shared_document,
    all_fingerprints,
    all_shared_documents,
    delete_unused_shared_document,
    set_document_path,
    set_fingerprint,
    set_shared_document_path,
    trash_document,
)
from applicanvas.preview import beginning
from applicanvas.recognize import kind_of


class FolderEmpty(Exception):
    """All files are gone at once. Then the folder was probably moved or is not connected, and the board stays as it is."""


def refresh(db, folder, today):
    """Returns lists of paths: "added", "renamed", "removed", "unclear" could not be recognized and were not added, and
    "missing" are shared documents without a file that a job still lists as sent. Those entries stay, they are part of what
    you sent.
    """
    rows = db.execute("SELECT id, job_id, path, deleted_on, fingerprint FROM document").fetchall()
    job_of = {PurePosixPath(row["path"]).parent.as_posix(): row["job_id"] for row in rows}
    active = [row for row in rows if row["deleted_on"] is None]
    trashed = [row for row in rows if row["deleted_on"] is not None]
    removed, new, renamed = compare(folder, active, job_of, trashed)
    if removed and len(removed) == len(active):
        raise FolderEmpty

    for row, path in renamed:
        set_document_path(db, row["id"], path)
    for row in removed:
        trash_document(db, row["id"], today)
    trashed_jobs = {row["id"] for row in db.execute("SELECT id FROM job WHERE deleted_on IS NOT NULL")}
    added, unclear = [], []
    for path in new:
        job_id = job_of[PurePosixPath(path).parent.as_posix()]
        if job_id in trashed_jobs:
            continue
        kind = recognized(folder / path)
        if kind == "unknown":
            unclear.append(path)
        else:
            add_document(db, job_id, kind, path, today)
            added.append(path)

    lost, new, renamed_shared = compare(folder, all_shared_documents(db), ["shared-documents"])
    for row, path in renamed_shared:
        set_shared_document_path(db, row["id"], path)
    missing = [row["path"] for row in lost if not delete_unused_shared_document(db, row["id"])]
    for path in new:
        add_shared_document(db, path, today)
        added.append(path)

    remember_contents(db, folder, again=True)
    return {
        "added": added,
        "renamed": [path for _, path in [*renamed, *renamed_shared]],
        "removed": [row["path"] for row in [*removed, *lost] if row["path"] not in missing],
        "unclear": unclear,
        "missing": missing,
    }


def compare(folder, rows, places, trashed=()):
    """Returns the rows without a file, the paths without a row, and pairs of a row and the new path of its renamed file.
    A file whose entry is in the trash is known too, otherwise a deleted PDF would come back.
    """
    known = {normalize("NFC", row["path"]) for row in [*rows, *trashed]}
    names = {place: pdfs_in(folder, place) for place in places}
    new = [path for paths in names.values() for path in paths if normalize("NFC", path) not in known]
    lost = [row for row in rows if not is_there(folder, row["path"])]
    renamed = []
    if new and any(row["fingerprint"] for row in lost):
        content = {path: fingerprint(folder / path) for path in new}
        for row in list(lost):
            place = PurePosixPath(row["path"]).parent
            path = next((p for p in new if PurePosixPath(p).parent == place and content[p] and content[p] == row["fingerprint"]), None)
            if path:
                renamed.append((row, path))
                lost.remove(row)
                new.remove(path)
    return lost, new, renamed


def is_there(folder, path):
    """Asks for the exact name, because a Mac also finds "Grades.pdf" if the file is called "grades.pdf" by now."""
    file = folder / path
    return file.is_file() and normalize("NFC", file.name) in {normalize("NFC", other.name) for other in file.parent.iterdir()}


def pdfs_in(folder, place):
    """The paths of the PDFs in this subfolder, oldest first, so that the newest one counts as the newest version."""
    if not (folder / place).is_dir():
        return []
    files = [file for file in (folder / place).iterdir() if file.suffix.lower() == ".pdf" and not file.name.startswith(".") and file.is_file()]
    return [f"{place}/{file.name}" for file in sorted(files, key=lambda file: file.stat().st_mtime)]


def fingerprint(file):
    try:
        with file.open("rb") as content:
            return file_digest(content, "sha256").hexdigest()
    except OSError:
        return None


def remember_contents(db, folder, again=False):
    """Stores the fingerprint of every file that has none yet. again=True also reads the others, they may have been edited."""
    for table, row in all_fingerprints(db):
        if again or row["fingerprint"] is None:
            current = fingerprint(folder / row["path"])
            if current and current != row["fingerprint"]:
                set_fingerprint(db, table, row["id"], current)


def recognized(file):
    try:
        data = file.read_bytes()
        return kind_of(file.name, lambda: beginning(data)) if data.startswith(b"%PDF-") else "unknown"
    except OSError:
        return "unknown"
