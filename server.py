"""Answers the requests of the browser.

Usage: python3 server.py [data folder]    default: sample_data
"""
import sqlite3
import sys
from contextlib import closing
from datetime import date
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware

from database import (
    add_job,
    add_status,
    all_companies,
    all_jobs,
    connect,
    document_by_id,
    documents_of,
    find_or_add_company,
    forget_positions,
    history_of,
    move_company,
    move_job,
    next_redo,
    prepare,
    redo_status,
    undo_status,
    update_job,
)

FOLDER = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "sample_data"

app = FastAPI(title="Application Map")
# Only accept requests addressed to this computer, not through foreign web addresses that point here
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


class Position(BaseModel):
    """What the browser has to send when something is moved: two numbers. FastAPI rejects anything else."""
    x: float
    y: float


class StatusChange(BaseModel):
    status: str


class JobFacts(BaseModel):
    """What the form sends. Only the title is required, everything else may stay empty."""
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1)
    location: str | None = None
    start_date: date | None = None
    url: HttpUrl | None = None    # only http and https, so a click on it can never run code
    contact: str | None = None
    salary: str | None = None
    priority: int | None = Field(default=None, ge=1)
    description: str | None = None
    fit: str | None = None
    drawback: str | None = None
    note: str | None = None

    @field_validator("*", mode="before")
    @classmethod
    def empty_means_none(cls, value):
        """A form sends empty fields as "". In the database, empty is always NULL."""
        return None if isinstance(value, str) and not value.strip() else value


class NewJob(JobFacts):
    company: str = Field(min_length=1)
    status: str = "idea"


@app.get("/api/companies")
def list_companies():
    with closing(connect(FOLDER)) as db:
        return [dict(company) for company in all_companies(db)]


@app.get("/api/jobs")
def list_jobs():
    """All jobs, each with its documents and its status history."""
    with closing(connect(FOLDER)) as db:
        return [
            {
                **dict(job),
                "redo": next_redo(db, job["id"]),    # null if there is nothing to redo
                "documents": [dict(d) for d in documents_of(db, job["id"])],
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
        except sqlite3.IntegrityError:
            raise HTTPException(422, "This status does not exist.")
    return {"id": job_id}


@app.put("/api/jobs/{job_id}", status_code=204)
def edit_job(job_id: int, facts: JobFacts):
    with closing(connect(FOLDER)) as db, db:
        if not update_job(db, job_id, facts.model_dump(mode="json")):
            raise HTTPException(404, "This job does not exist.")


@app.get("/documents/{document_id}")
def show_document(document_id: int):
    """The PDF for a document ID. The path comes from the database, never from the address."""
    with closing(connect(FOLDER)) as db:
        document = document_by_id(db, document_id)
    if document is None:
        raise HTTPException(404, "This document does not exist.")
    file = FOLDER / document["path"]
    if not file.is_file():
        raise HTTPException(404, f"The file is missing in the folder: {document['path']}")
    return FileResponse(file, content_disposition_type="inline")    # show it instead of downloading it


@app.put("/api/companies/{company_id}/position")
def update_company_position(company_id: int, position: Position):
    with closing(connect(FOLDER)) as db:
        if not move_company(db, company_id, position.x, position.y):
            raise HTTPException(404, "This company does not exist.")
    return position


@app.put("/api/jobs/{job_id}/position")
def update_job_position(job_id: int, position: Position):
    with closing(connect(FOLDER)) as db:
        if not move_job(db, job_id, position.x, position.y):
            raise HTTPException(404, "This job does not exist.")
    return position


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


@app.delete("/api/positions", status_code=204)
def reset_positions():
    with closing(connect(FOLDER)) as db:
        forget_positions(db)


# The map itself. Comes last so that the addresses above take priority.
app.mount("/", StaticFiles(directory=Path(__file__).parent / "map", html=True))


if __name__ == "__main__":
    if not FOLDER.is_dir():
        sys.exit(f"This folder does not exist: {FOLDER}")
    with closing(connect(FOLDER)) as db:
        prepare(db)
    uvicorn.run(app, host="127.0.0.1", port=8000)    # 127.0.0.1: only this computer
