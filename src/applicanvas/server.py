"""Answers the requests of the browser.

Usage: python -m applicanvas [data folder]    default: sample_data
"""
import json
import sqlite3
import sys
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from pypdfium2 import PdfiumError
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from applicanvas.database import (
    add_area,
    add_card,
    add_document,
    add_job,
    add_shared_document,
    add_status,
    all_areas,
    all_cards,
    all_companies,
    all_jobs,
    all_shared_documents,
    all_suggestions,
    any_path_of,
    change_company,
    connect,
    delete_area_for_good,
    delete_document_for_good,
    delete_for_good,
    delete_old_documents,
    delete_suggestion,
    document_by_id,
    documents_of,
    empty_old_trash,
    find_or_add_company,
    forget_positions,
    history_of,
    include_shared_document,
    job_names,
    mark_document,
    label_card,
    move_card,
    move_job,
    next_redo,
    prepare,
    record_sent,
    redo_status,
    rename_company,
    restore_area,
    restore_document,
    restore_job,
    set_shared_document_path,
    shared_document_by_id,
    shared_documents_of,
    trash_area,
    trash_card,
    trash_document,
    trash_job,
    trashed_areas,
    trashed_documents,
    trashed_jobs,
    undo_status,
    update_area,
    update_job,
)
from applicanvas.facts import JobFacts
from applicanvas.files import fill_upload_folder, new_job_folder, rename_pdf, save_pdf
from applicanvas.folder import data_folder
from applicanvas.mac import can_choose_folder, choose_folder, open_in_finder
from applicanvas.originals import find_copied, pdfs_in, put_into_trash
from applicanvas.preview import beginning, first_page
from applicanvas.recognize import kind_of, read_letter, split_folder_name
from applicanvas.refresh import FolderEmpty, refresh, remember_contents
from applicanvas.sorting import sort_files

FOLDER = data_folder()
HOST, PORT = "127.0.0.1", 8000    # this address only answers this computer
MAX_PDF_BYTES = 25 * 1024 * 1024
TRASH_DAYS = 30    # after this many days a deleted job or document is gone for good

app = FastAPI(title="Applicanvas")
# Only accept requests addressed to this computer, not through foreign web addresses that point here
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


class Position(BaseModel):
    """What the browser has to send when something is moved: two numbers. FastAPI rejects anything else."""
    x: float
    y: float


class MovedCard(Position):
    id: int


class Area(Position):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1)
    color: Literal["blue", "yellow", "green", "purple", "pink", "gray"]
    width: float = Field(gt=0)
    height: float = Field(gt=0)


class ChangedArea(Area):
    """If the area was moved, the cards on it moved along."""
    cards: list[MovedCard] = []


class StatusChange(BaseModel):
    status: str


class SentMark(BaseModel):
    sent: bool


class IncludedMark(BaseModel):
    included: bool


class UploadChoice(BaseModel):
    """The IDs of the documents you want to upload."""
    documents: list[int]
    shared_documents: list[int]


class CompanyName(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1)


class CardLabel(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    label: str | None = None


class NewCard(CardLabel):
    company: str = Field(min_length=1)


class ChosenCard(BaseModel):
    card_id: int


class EditedJob(JobFacts):
    company: str = Field(min_length=1)


class NewJob(JobFacts):
    company: str = Field(min_length=1)
    status: str = "idea"
    suggestion: int | None = None    # the ID, if the form was filled in by a suggestion


@app.get("/api/companies")
def list_companies():
    with closing(connect(FOLDER)) as db:
        return [dict(company) for company in all_companies(db)]


@app.get("/api/cards")
def list_cards():
    with closing(connect(FOLDER)) as db:
        return [dict(card) for card in all_cards(db)]


@app.post("/api/cards", status_code=201)
def create_card(new: NewCard):
    """An empty card. The company may already have others."""
    with closing(connect(FOLDER)) as db, db:
        return {"id": add_card(db, find_or_add_company(db, new.company), new.label or None)}


@app.put("/api/cards/{card_id}/label", status_code=204)
def update_card_label(card_id: int, card: CardLabel):
    with closing(connect(FOLDER)) as db, db:
        if not label_card(db, card_id, card.label):
            raise HTTPException(404, "This card does not exist.")


@app.put("/api/cards/{card_id}/position", status_code=204)
def update_card_position(card_id: int, position: Position):
    with closing(connect(FOLDER)) as db, db:
        if not move_card(db, card_id, position.x, position.y):
            raise HTTPException(404, "This card does not exist.")


@app.delete("/api/cards/{card_id}", status_code=204)
def move_card_to_trash(card_id: int):
    """All jobs of the card at once: either all of them are in the trash or none."""
    with closing(connect(FOLDER)) as db, db:
        if not trash_card(db, card_id, date.today().isoformat()):
            raise HTTPException(404, "This card is not on the board.")


@app.get("/api/jobs")
def list_jobs():
    """All jobs, each with its documents and its status history."""
    with closing(connect(FOLDER)) as db:
        return [
            {
                **dict(job),
                "redo": next_redo(db, job["id"]),    # null if there is nothing to redo
                "documents": [dict(d) for d in documents_of(db, job["id"])],
                "shared_documents": shared_documents_of(db, job["id"]),    # only the IDs
                "history": [dict(change) for change in history_of(db, job["id"])],
            }
            for job in all_jobs(db)
        ]


@app.post("/api/jobs", status_code=201)
def create_job(new: NewJob):
    with closing(connect(FOLDER)) as db:
        try:
            with db:    # all or nothing: if the job is rejected, a new company is not kept either
                company_id = find_or_add_company(db, new.company)
                job_id = add_job(db, company_id, new.model_dump(mode="json"), new.status, date.today().isoformat())
                if new.suggestion is not None:
                    delete_suggestion(db, new.suggestion)
        except sqlite3.IntegrityError:
            raise HTTPException(422, "This status does not exist.")
    return {"id": job_id}


@app.get("/api/suggestions")
def list_suggestions():
    """Jobs that a language model found. They only become real jobs through create_job."""
    with closing(connect(FOLDER)) as db:
        return [{**json.loads(row["facts"]), "id": row["id"], "created_on": row["created_on"]} for row in all_suggestions(db)]


@app.delete("/api/suggestions/{suggestion_id}", status_code=204)
def dismiss_suggestion(suggestion_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not delete_suggestion(db, suggestion_id):
            raise HTTPException(404, "This suggestion does not exist.")


@app.put("/api/jobs/{job_id}", status_code=204)
def edit_job(job_id: int, edited: EditedJob):
    with closing(connect(FOLDER)) as db, db:
        if not change_company(db, job_id, edited.company):
            raise HTTPException(404, "This job does not exist.")
        update_job(db, job_id, edited.model_dump(mode="json"))


@app.put("/api/jobs/{job_id}/card", status_code=204)
def move_job_to_card(job_id: int, chosen: ChosenCard):
    """The job was dropped onto another card. If that belongs to another company, the job does too from now on."""
    with closing(connect(FOLDER)) as db, db:
        if not move_job(db, job_id, chosen.card_id):
            raise HTTPException(404, "This job or this card does not exist.")


@app.delete("/api/jobs/{job_id}", status_code=204)
def move_to_trash(job_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not trash_job(db, job_id, date.today().isoformat()):
            raise HTTPException(404, "This job does not exist.")


@app.put("/api/companies/{company_id}/name")
def update_company_name(company_id: int, company: CompanyName):
    """With the name of another company, both become one. The answer is the ID of the company that has the jobs now."""
    with closing(connect(FOLDER)) as db, db:
        new_id = rename_company(db, company_id, company.name)
        if new_id is None:
            raise HTTPException(404, "This company does not exist.")
    return {"id": new_id}


@app.get("/api/trash")
def list_trash():
    """Everything in the trash, each entry with the days that are left to restore it."""
    def with_days_left(row):
        return {**dict(row), "days_left": TRASH_DAYS - (date.today() - date.fromisoformat(row["deleted_on"])).days}

    with closing(connect(FOLDER)) as db:
        return {
            "jobs": [with_days_left(job) for job in trashed_jobs(db)],
            "documents": [with_days_left(document) for document in trashed_documents(db)],
            "areas": [with_days_left(area) for area in trashed_areas(db)],
        }


@app.post("/api/trash/jobs/{job_id}/restore", status_code=204)
def restore_from_trash(job_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not restore_job(db, job_id):
            raise HTTPException(404, "This job is not in the trash.")


@app.delete("/api/trash/jobs/{job_id}", status_code=204)
def delete_from_trash(job_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not delete_for_good(db, job_id):
            raise HTTPException(404, "This job is not in the trash.")


@app.delete("/api/documents/{document_id}", status_code=204)
def move_document_to_trash(document_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not trash_document(db, document_id, date.today().isoformat()):
            raise HTTPException(404, "This document does not exist.")


@app.post("/api/trash/documents/{document_id}/restore", status_code=204)
def restore_document_from_trash(document_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not restore_document(db, document_id):
            raise HTTPException(404, "This document is not in the trash.")


@app.delete("/api/trash/documents/{document_id}", status_code=204)
def delete_document_from_trash(document_id: int):
    with closing(connect(FOLDER)) as db:
        with db:
            path = delete_document_for_good(db, document_id)
    if path is None:
        raise HTTPException(404, "This document is not in the trash.")
    delete_file(path)


def delete_file(path):
    """Runs after the entry is gone. The other way round, an error would leave an entry without a file."""
    (FOLDER / path).unlink(missing_ok=True)    # you may have deleted it in Finder already


async def read_pdf(request):
    """The body of the request is the file itself. Rejects everything that is not a PDF."""
    # Other websites cannot send this type here without asking the browser first, and it says no
    if request.headers.get("content-type") != "application/pdf":
        raise HTTPException(415, "Only PDF files are possible.")
    if int(request.headers.get("content-length", 0)) > MAX_PDF_BYTES:
        raise HTTPException(413, "The file is larger than 25 MB.")
    data = await request.body()
    if not data.startswith(b"%PDF-"):    # the name alone proves nothing, the content does
        raise HTTPException(415, "This file is not a PDF.")
    return data


def file_of(document):
    """The path comes from the database, never from the address."""
    if document is None:
        raise HTTPException(404, "This document does not exist.")
    file = FOLDER / document["path"]
    if not file.is_file():
        raise HTTPException(404, f"The file is missing in the folder: {document['path']}")
    return file


def send_pdf(document):
    return FileResponse(
        file_of(document),
        content_disposition_type="inline",       # show it instead of downloading it
        headers={"Cache-Control": "no-cache"},    # always check for a newer version, you may have edited the file
    )


@app.post("/api/recognize")
async def recognize(name: str, request: Request, folder: str | None = None):
    """Says what a PDF is, before it is saved. "unknown" means that the person has to decide.

    With a folder, a cover letter also tells its company and job: what the letter says itself, and how the name of the
    folder splits into both.
    """
    data = await read_pdf(request)
    kind = await run_in_threadpool(kind_of, name, lambda: beginning(data))    # other requests do not have to wait
    found = {"kind": kind, "letter": None, "folder_names": None}
    if folder and kind == "cover_letter":
        text = await run_in_threadpool(beginning, data)
        found |= {"letter": read_letter(text), "folder_names": split_folder_name(folder, text, name)}
    return found


class FoundFile(BaseModel):
    folder: str    # the first subfolder, "" for a loose file
    name: str
    kind: str
    letter: tuple[str | None, str | None, str | None] | None = None
    folder_names: tuple[str, str] | None = None


@app.post("/api/sort")
def sort(files: list[FoundFile]):
    """Suggests which file belongs to which job. Nothing is saved, the person checks it first."""
    return sort_files([file.model_dump() for file in files])


class FolderRequest(BaseModel):    # as JSON, because other websites cannot send that here without asking the browser first
    model_config = ConfigDict(extra="forbid")


@app.get("/api/folder")
def data_folder_name():
    """Which folder is open. The board shows it, because a test board looks just like the real one."""
    folder = FOLDER.resolve()
    return {"name": folder.name, "path": str(folder)}


@app.post("/api/refresh")
def refresh_from_folder(_: FolderRequest):
    """Compares the board with the folder, after you deleted or added PDFs in Finder."""
    with closing(connect(FOLDER)) as db, db:
        try:
            return refresh(db, FOLDER, date.today().isoformat())
        except FolderEmpty:
            raise HTTPException(409, "All files are gone. Is the folder still in its place?")


chosen = []    # the PDFs of the folder you chose last. The browser asks for them by number, it never names a path


@app.post("/api/chosen-folder")
def choose_folder_to_add(_: FolderRequest):
    """Lets you choose a folder of applications. The app's own window needs it, its file window only takes single files."""
    folder = choose_folder("Choose the folder with your applications")
    if folder is None:
        return {"folder": None, "files": []}
    chosen[:] = pdfs_in(folder, FOLDER.resolve())
    return {"folder": folder.name, "files": [str(path.relative_to(folder)) for path in chosen]}


@app.get("/api/chosen-folder/{number}")
def chosen_file(number: int):
    if not 0 <= number < len(chosen) or not chosen[number].is_file():
        raise HTTPException(404, "This file is gone.")
    return FileResponse(chosen[number], media_type="application/pdf")


@app.get("/api/originals")
def originals_possible():
    return {"possible": can_choose_folder()}


@app.post("/api/sorted-folder")
def open_sorted_folder(_: FolderRequest):
    folder = FOLDER / "applications"
    if not folder.is_dir():
        raise HTTPException(404, "There is no sorted folder yet.")
    return {"folder": str(folder.resolve()), "opened": open_in_finder(folder)}


originals = []    # what the last search found. Only these files can go to the trash, the browser never names a path


@app.post("/api/originals/find")
def find_originals(_: FolderRequest):
    """Lets you choose the folder and finds the PDFs in it that the app has an identical copy of."""
    folder = choose_folder("Which folder did you add to Applicanvas?")
    if folder is None:
        return {"folder": None}
    copied, others = find_copied(folder, FOLDER, saved_paths())
    originals[:] = copied
    return {"folder": folder.name, "copied": [path.name for path in copied], "others": [path.name for path in others]}


@app.post("/api/originals/trash")
def trash_originals(_: FolderRequest):
    """Puts the found originals into the trash of the computer, where you can get them back."""
    todo, originals[:] = originals[:], []
    return {"moved": put_into_trash(todo, saved_paths())}


def saved_paths():
    with closing(connect(FOLDER)) as db:
        documents = [document for job in all_jobs(db) for document in documents_of(db, job["id"])]
        return [FOLDER / document["path"] for document in [*documents, *all_shared_documents(db)]]


@app.post("/api/jobs/{job_id}/documents", status_code=201)
async def upload_document(job_id: int, kind: str, name: str, request: Request):
    """Saves a copy of a PDF in the folder of the job."""
    data = await read_pdf(request)
    with closing(connect(FOLDER)) as db:
        job = job_names(db, job_id)
        if job is None:
            raise HTTPException(404, "This job does not exist.")
        known_path = any_path_of(db, job_id)
        folder = (FOLDER / known_path).parent if known_path else None
        if folder is None or not folder.is_dir():
            folder = new_job_folder(FOLDER, job["company"], job["title"])
        path = save_pdf(folder, name, data)
        # A folder knows no transaction. So first the file, then the entry, and if that fails the copy goes again
        try:
            with db:
                add_document(db, job_id, kind, path.relative_to(FOLDER).as_posix(), date.today().isoformat())
                remember_contents(db, FOLDER)
        except sqlite3.IntegrityError:
            path.unlink()
            raise HTTPException(422, "This kind of document does not exist.")
    return {"path": path.relative_to(FOLDER).as_posix()}


@app.put("/api/documents/{document_id}/sent", status_code=204)
def mark_as_sent(document_id: int, mark: SentMark):
    with closing(connect(FOLDER)) as db, db:
        if not mark_document(db, document_id, mark.sent):
            raise HTTPException(404, "This document does not exist.")


@app.get("/documents/{document_id}")
def show_document(document_id: int):
    with closing(connect(FOLDER)) as db:
        document = document_by_id(db, document_id)
    return send_pdf(document)


@app.get("/documents/{document_id}/preview")
def show_preview(document_id: int):
    """The first page as a picture. It is drawn anew each time, so it always shows the current file."""
    with closing(connect(FOLDER)) as db:
        document = document_by_id(db, document_id)
    try:
        picture = first_page(file_of(document))
    except PdfiumError:
        raise HTTPException(415, "This PDF cannot be drawn.")
    return Response(picture, media_type="image/png", headers={"Cache-Control": "no-cache"})


@app.get("/api/shared-documents")
def list_shared_documents():
    with closing(connect(FOLDER)) as db:
        return [dict(document) for document in all_shared_documents(db)]


@app.post("/api/shared-documents", status_code=201)
async def upload_shared_document(name: str, request: Request):
    """Saves a copy of a PDF that belongs to no single job."""
    data = await read_pdf(request)
    folder = FOLDER / "shared-documents"
    folder.mkdir(exist_ok=True)
    path = save_pdf(folder, name, data).relative_to(FOLDER).as_posix()
    with closing(connect(FOLDER)) as db, db:
        document_id = add_shared_document(db, path, date.today().isoformat())
        remember_contents(db, FOLDER)
        return {"id": document_id}


class FileName(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1)


@app.put("/api/shared-documents/{document_id}/name")
def rename_shared_document(document_id: int, new: FileName):
    """Renames the file itself, so every later upload uses the new name too. The ticks at the jobs stay."""
    with closing(connect(FOLDER)) as db:
        old_path = file_of(shared_document_by_id(db, document_id))
        path = rename_pdf(old_path, new.name)
        try:
            with db:
                set_shared_document_path(db, document_id, path.relative_to(FOLDER).as_posix())
        except sqlite3.Error:
            path.rename(old_path)    # otherwise the board would look for a file that has another name
            raise
    return {"path": path.relative_to(FOLDER).as_posix()}


@app.get("/shared-documents/{document_id}")
def show_shared_document(document_id: int):
    with closing(connect(FOLDER)) as db:
        document = shared_document_by_id(db, document_id)
    return send_pdf(document)


@app.put("/api/jobs/{job_id}/shared-documents/{document_id}", status_code=204)
def mark_as_included(job_id: int, document_id: int, mark: IncludedMark):
    with closing(connect(FOLDER)) as db:
        try:
            with db:
                include_shared_document(db, job_id, document_id, mark.included)
        except sqlite3.IntegrityError:    # one of the two foreign keys points to nothing
            raise HTTPException(404, "This job or this document does not exist.")


def chosen_paths(db, job_id, choice):
    """The paths of the chosen documents. Rejects documents that do not belong to this job."""
    own = {document["id"]: document["path"] for document in documents_of(db, job_id)}
    shared = {document["id"]: document["path"] for document in all_shared_documents(db)}
    try:
        paths = [own[id] for id in choice.documents] + [shared[id] for id in choice.shared_documents]
    except KeyError:
        raise HTTPException(404, "This job does not have one of these documents.")
    if not paths:
        raise HTTPException(422, "Choose at least one document.")
    return paths


@app.post("/api/jobs/{job_id}/upload-folder")
def prepare_upload(job_id: int, choice: UploadChoice):
    """Puts the chosen PDFs into one folder and opens it. The next upload replaces them, so copies never pile up."""
    with closing(connect(FOLDER)) as db:
        paths = chosen_paths(db, job_id, choice)
    folder = FOLDER / "upload"
    try:
        fill_upload_folder(folder, [FOLDER / path for path in paths])
    except FileNotFoundError:
        raise HTTPException(409, "One of the files is gone.")
    return {"folder": str(folder.resolve()), "opened": open_in_finder(folder)}


@app.post("/api/jobs/{job_id}/sent", status_code=204)
def confirm_sent(job_id: int, choice: UploadChoice):
    """After the upload: all ticks and the status in one transaction, so they can never contradict each other."""
    with closing(connect(FOLDER)) as db, db:
        if job_names(db, job_id) is None:
            raise HTTPException(404, "This job does not exist.")
        chosen_paths(db, job_id, choice)
        record_sent(db, job_id, choice.documents, choice.shared_documents, date.today().isoformat())


@app.post("/api/jobs/{job_id}/status-changes", status_code=201)
def change_status(job_id: int, change: StatusChange):
    """Appends an entry to the history."""
    with closing(connect(FOLDER)) as db:
        try:
            with db:
                add_status(db, job_id, change.status, date.today().isoformat())
        except sqlite3.IntegrityError:
            # The rules from schema.sql: only allowed statuses, only existing jobs
            raise HTTPException(422, "This status or this job does not exist.")
    return change


@app.post("/api/jobs/{job_id}/status-changes/undo", status_code=204)
def undo_status_change(job_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not undo_status(db, job_id):
            raise HTTPException(409, "There is no status change to undo.")


@app.post("/api/jobs/{job_id}/status-changes/redo", status_code=204)
def redo_status_change(job_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not redo_status(db, job_id):
            raise HTTPException(409, "There is no status change to redo.")


@app.get("/api/areas")
def list_areas():
    with closing(connect(FOLDER)) as db:
        return [dict(area) for area in all_areas(db)]


@app.post("/api/areas", status_code=201)
def create_area(area: Area):
    with closing(connect(FOLDER)) as db, db:
        return {"id": add_area(db, area.model_dump())}


@app.put("/api/areas/{area_id}", status_code=204)
def change_area(area_id: int, area: ChangedArea):
    """Area and cards in one transaction: either everything has moved or nothing."""
    with closing(connect(FOLDER)) as db, db:
        if not update_area(db, area_id, area.model_dump(exclude={"cards"})):
            raise HTTPException(404, "This area does not exist.")
        for card in area.cards:
            if not move_card(db, card.id, card.x, card.y):
                raise HTTPException(404, "One of the cards does not exist.")    # undoes the changes above too


@app.delete("/api/areas/{area_id}", status_code=204)
def move_area_to_trash(area_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not trash_area(db, area_id, date.today().isoformat()):
            raise HTTPException(404, "This area does not exist.")


@app.post("/api/trash/areas/{area_id}/restore", status_code=204)
def restore_area_from_trash(area_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not restore_area(db, area_id):
            raise HTTPException(404, "This area is not in the trash.")


@app.delete("/api/trash/areas/{area_id}", status_code=204)
def delete_area_from_trash(area_id: int):
    with closing(connect(FOLDER)) as db, db:
        if not delete_area_for_good(db, area_id):
            raise HTTPException(404, "This area is not in the trash.")


@app.delete("/api/positions", status_code=204)
def reset_positions():
    with closing(connect(FOLDER)) as db:
        forget_positions(db)


class FreshFiles(StaticFiles):
    """Without this header browsers guess how long a file stays valid, and show the old board after an update."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"    # keep it, but ask every time whether it has changed
        return response


# The board itself. Comes last so that the addresses above take priority.
app.mount("/", FreshFiles(directory=Path(__file__).parent / "static", html=True))


def open_data_folder():
    """Brings the database up to date and empties the old trash, before the first request."""
    if not FOLDER.is_dir():
        sys.exit(f"This folder does not exist: {FOLDER}")
    with closing(connect(FOLDER)) as db:
        prepare(db)
        deleted_until = (date.today() - timedelta(days=TRASH_DAYS)).isoformat()
        with db:
            old_paths = delete_old_documents(db, deleted_until)
            empty_old_trash(db, deleted_until)
            remember_contents(db, FOLDER)    # files from before the fingerprints
    for old_path in old_paths:
        delete_file(old_path)


def main():
    open_data_folder()
    uvicorn.run(app, host=HOST, port=PORT)
