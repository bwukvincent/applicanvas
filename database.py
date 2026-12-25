"""Everything that talks to the database lives in this file."""
import sqlite3
from pathlib import Path

SCHEMA = Path(__file__).parent / "schema.sql"
MIGRATIONS = Path(__file__).parent / "migrations"

# The columns of a job that the form fills in
JOB_FACTS = (
    "title", "location", "start_date", "url", "contact", "salary", "priority",
    "description", "fit", "drawback", "note",
)


def connect(data_folder):
    """Opens the database in the data folder."""
    db = sqlite3.connect(Path(data_folder) / "applications.db")
    db.row_factory = sqlite3.Row              # columns by name: row["title"] instead of row[2]
    db.execute("PRAGMA foreign_keys = ON")    # SQLite does not check foreign keys otherwise
    return db


def prepare(db):
    """Creates the tables and applies every migration this database does not have yet. Runs once at the start."""
    db.executescript(SCHEMA.read_text(encoding="utf-8"))
    done = db.execute("PRAGMA user_version").fetchone()[0]    # a number SQLite keeps in the file for us
    for file in sorted(MIGRATIONS.glob("*.sql")):
        number = int(file.name[:3])
        if number > done:
            # One transaction: either the whole migration counts or nothing of it
            sql = file.read_text(encoding="utf-8")
            db.executescript(f"BEGIN;\n{sql}\nPRAGMA user_version = {number};\nCOMMIT;")


def add_company(db, name, note):
    return db.execute("INSERT INTO company (name, note) VALUES (?, ?)", (name, note)).lastrowid


def find_or_add_company(db, name):
    """The ID of the company with this name. Upper and lower case do not matter. Unknown companies are added."""
    company = db.execute("SELECT id FROM company WHERE name = ? COLLATE NOCASE", (name,)).fetchone()
    return company["id"] if company else add_company(db, name, None)


def add_job(db, company_id, facts, status, since):
    """Adds the job and its first status. Without a status it would be missing on the map.

    facts maps column names from JOB_FACTS to values. Whatever is missing stays empty.
    """
    # Only the fixed names from JOB_FACTS become part of the SQL text, the values go in through "?"
    columns = ", ".join(JOB_FACTS)
    marks = ", ".join("?" for _ in JOB_FACTS)
    job_id = db.execute(
        f"INSERT INTO job (company_id, {columns}) VALUES (?, {marks})",
        (company_id, *(facts.get(name) for name in JOB_FACTS)),
    ).lastrowid
    add_status(db, job_id, status, since)
    return job_id


def update_job(db, job_id, facts):
    """Replaces all facts of a job. Returns False if the job does not exist."""
    assignments = ", ".join(f"{name} = ?" for name in JOB_FACTS)
    return db.execute(
        f"UPDATE job SET {assignments} WHERE id = ?",
        (*(facts.get(name) for name in JOB_FACTS), job_id),
    ).rowcount == 1


def trash_job(db, job_id, today):
    """Hides the job. Returns False if there is no such job on the map."""
    return db.execute(
        "UPDATE job SET deleted_on = ? WHERE id = ? AND deleted_on IS NULL", (today, job_id)
    ).rowcount == 1


def restore_job(db, job_id):
    """Brings a job back from the trash, with its history, its documents and its place on the map."""
    return db.execute(
        "UPDATE job SET deleted_on = NULL WHERE id = ? AND deleted_on IS NOT NULL", (job_id,)
    ).rowcount == 1


def trashed_jobs(db):
    return db.execute(
        """
        SELECT job.id, job.title, job.deleted_on, company.name AS company
        FROM job JOIN company ON company.id = job.company_id
        WHERE job.deleted_on IS NOT NULL
        ORDER BY job.deleted_on DESC, job.id DESC
        """
    ).fetchall()


def delete_for_good(db, job_id):
    """Deletes a job, but only if it is in the trash. The PDFs stay in the folder, only their entries go."""
    if not any(job["id"] == job_id for job in trashed_jobs(db)):
        return False
    # The foreign keys demand this order: first everything that points to the job, then the job itself
    db.execute("DELETE FROM document WHERE job_id = ?", (job_id,))
    db.execute("DELETE FROM status_change WHERE job_id = ?", (job_id,))
    db.execute("DELETE FROM job WHERE id = ?", (job_id,))
    db.execute("DELETE FROM company WHERE id NOT IN (SELECT company_id FROM job)")
    return True


def empty_old_trash(db, deleted_until):
    """Deletes everything for good that went into the trash on this day or earlier."""
    for job in trashed_jobs(db):
        if job["deleted_on"] <= deleted_until:
            delete_for_good(db, job["id"])


def add_status(db, job_id, status, since):
    """Appends a status. As in any editor, a new change ends the chance to redo older ones."""
    db.execute("DELETE FROM status_change WHERE job_id = ? AND undone = 1", (job_id,))
    db.execute(
        "INSERT INTO status_change (job_id, status, since) VALUES (?, ?, ?)",
        (job_id, status, since),
    )


def undo_status(db, job_id):
    """Hides the latest status. Returns False if there is only the first one, which has to stay."""
    history = history_of(db, job_id)
    if len(history) < 2:
        return False
    db.execute("UPDATE status_change SET undone = 1 WHERE id = ?", (history[0]["id"],))
    return True


def redo_status(db, job_id):
    """Brings back the status that was undone last. Returns False if there is none."""
    change = next_redo(db, job_id)
    if change is None:
        return False
    db.execute("UPDATE status_change SET undone = 0 WHERE id = ?", (change["id"],))
    return True


def next_redo(db, job_id):
    """Undo goes from new to old, so the oldest hidden status is the one that was undone last."""
    return db.execute(
        "SELECT id, status FROM status_change WHERE job_id = ? AND undone = 1 ORDER BY since, id LIMIT 1",
        (job_id,),
    ).fetchone()


def add_document(db, job_id, kind, path, added_on, sent=False):
    db.execute(
        "INSERT INTO document (job_id, kind, path, added_on, sent) VALUES (?, ?, ?, ?, ?)",
        (job_id, kind, path, added_on, sent),
    )


def mark_document(db, document_id, sent):
    """Notes whether this version was sent. Returns False if the document does not exist."""
    return db.execute("UPDATE document SET sent = ? WHERE id = ?", (sent, document_id)).rowcount == 1


def job_names(db, job_id):
    """Title and company of a job on the map, or None."""
    return db.execute(
        """
        SELECT job.title, company.name AS company
        FROM job JOIN company ON company.id = job.company_id
        WHERE job.id = ? AND job.deleted_on IS NULL
        """,
        (job_id,),
    ).fetchone()


def all_companies(db):
    """Companies with at least one job on the map. If all jobs are in the trash, the company is hidden too."""
    return db.execute(
        """
        SELECT * FROM company
        WHERE id IN (SELECT company_id FROM job WHERE deleted_on IS NULL)
        ORDER BY name
        """
    ).fetchall()


def all_jobs(db):
    """Every job that is not in the trash, together with its company and its current status."""
    return db.execute(
        """
        SELECT job.*, company.name AS company, company.note AS company_note, latest.status, latest.since
        FROM job
        JOIN company ON company.id = job.company_id
        JOIN status_change AS latest ON latest.id = (
            SELECT id FROM status_change
            WHERE job_id = job.id AND undone = 0
            ORDER BY since DESC, id DESC    -- latest first, on the same day the later entry wins
            LIMIT 1
        )
        WHERE job.deleted_on IS NULL
        ORDER BY company.name, job.start_date
        """
    ).fetchall()


def history_of(db, job_id):
    """All status changes of a job that have not been undone, latest first."""
    return db.execute(
        """
        SELECT id, status, since FROM status_change
        WHERE job_id = ? AND undone = 0
        ORDER BY since DESC, id DESC
        """,
        (job_id,),
    ).fetchall()


def documents_of(db, job_id):
    """All documents of a job, sorted by kind, the newest of each kind first."""
    return db.execute(
        "SELECT * FROM document WHERE job_id = ? ORDER BY kind, added_on DESC, id DESC", (job_id,)
    ).fetchall()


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
