"""Cleans up after the import: finds the PDFs that the app has an identical copy of and puts them into the trash."""
import os
from hashlib import sha256
from pathlib import Path

from send2trash import send2trash


def content_of(path):
    return sha256(path.read_bytes()).digest()


def contents_of(paths):
    return {content_of(path) for path in paths if path.is_file()}


def pdfs_in(folder, data_folder):
    """All PDFs in the folder and its subfolders. Folders with data of Applicanvas are left out, there the PDFs are the copies."""
    for place, subfolders, names in os.walk(folder):    # does not follow links to other folders
        place = Path(place)
        subfolders[:] = sorted(
            name for name in subfolders
            if not name.startswith(".") and place / name != data_folder and not (place / name / "applications.db").exists()
        )
        for name in sorted(names):
            path = place / name
            if name.lower().endswith(".pdf") and not name.startswith(".") and path.is_file() and not path.is_symlink():
                yield path


def find_copied(folder, data_folder, saved):
    """Returns the PDFs in the folder with an identical copy among the saved ones, and the PDFs without one."""
    data_folder = data_folder.resolve()
    folder = folder.resolve()
    if any((parent / "applications.db").exists() for parent in [folder, *folder.parents]):
        return [], []
    copies = contents_of(saved)
    copied, others = [], []
    for path in pdfs_in(folder, data_folder):
        (copied if content_of(path) in copies else others).append(path)
    return copied, others


def put_into_trash(paths, saved):
    """Returns how many went into the trash. Looks at every file again, because it may have changed since the search."""
    copies = contents_of(saved)
    moved = 0
    for path in paths:
        if path.is_file() and content_of(path) in copies:
            try:
                send2trash(path)
                moved += 1
            except OSError:    # not allowed there. The file stays, and the number tells
                continue
    return moved
