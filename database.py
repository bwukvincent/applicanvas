"""Everything that talks to the database lives in this file."""
import sqlite3
from pathlib import Path

SCHEMA = Path(__file__).parent / "schema.sql"


def connect(data_folder):
    """Opens the database in the data folder and creates missing tables."""
    db = sqlite3.connect(Path(data_folder) / "applications.db")
    db.row_factory = sqlite3.Row              # columns by name: row["title"] instead of row[2]
    db.execute("PRAGMA foreign_keys = ON")    # SQLite does not check foreign keys otherwise
    db.executescript(SCHEMA.read_text(encoding="utf-8"))
    return db


def add_company(db, name, note):
    return db.execute("INSERT INTO company (name, note) VALUES (?, ?)", (name, note)).lastrowid


def add_job(db, company_id, title, location, start_date, status, since):
    """Adds the job and its first status. Without a status it would be missing on the map."""
    job_id = db.execute(
        "INSERT INTO job (company_id, title, location, start_date) VALUES (?, ?, ?, ?)",
        (company_id, title, location, start_date),
    ).lastrowid
    add_status(db, job_id, status, since)
    return job_id


def add_status(db, job_id, status, since):
    db.execute(
        "INSERT INTO status_change (job_id, status, since) VALUES (?, ?, ?)",
        (job_id, status, since),
    )


def add_document(db, job_id, kind, path):
    db.execute("INSERT INTO document (job_id, kind, path) VALUES (?, ?, ?)", (job_id, kind, path))


def all_companies(db):
    return db.execute("SELECT * FROM company ORDER BY name").fetchall()


def all_jobs(db):
    """Every job, together with its company and its current status."""
    return db.execute(
        """
        SELECT job.*, company.name AS company, company.note AS company_note, latest.status, latest.since
        FROM job
        JOIN company ON company.id = job.company_id
        JOIN status_change AS latest ON latest.id = (
            SELECT id FROM status_change
            WHERE job_id = job.id
            ORDER BY since DESC, id DESC    -- latest first, on the same day the later entry wins
            LIMIT 1
        )
        ORDER BY company.name, job.start_date
        """
    ).fetchall()


def history_of(db, job_id):
    """All status changes of a job, latest first."""
    return db.execute(
        "SELECT status, since FROM status_change WHERE job_id = ? ORDER BY since DESC, id DESC",
        (job_id,),
    ).fetchall()


def documents_of(db, job_id):
    return db.execute("SELECT * FROM document WHERE job_id = ? ORDER BY kind", (job_id,)).fetchall()


def document_by_id(db, document_id):
    return db.execute("SELECT * FROM document WHERE id = ?", (document_id,)).fetchone()


def move_company(db, company_id, x, y):
    """Remembers the place on the map. Returns False if the company does not exist."""
    with db:    # saves at the end, changes nothing if there is an error
        return db.execute("UPDATE company SET x = ?, y = ? WHERE id = ?", (x, y, company_id)).rowcount == 1


def move_job(db, job_id, x, y):
    with db:
        return db.execute("UPDATE job SET x = ?, y = ? WHERE id = ?", (x, y, job_id)).rowcount == 1


def forget_positions(db):
    """Afterwards the map calculates every place again."""
    with db:
        db.execute("UPDATE company SET x = NULL, y = NULL")
        db.execute("UPDATE job SET x = NULL, y = NULL")
