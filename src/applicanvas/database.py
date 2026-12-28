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


def add_card(db, company_id, label=None):
    return db.execute("INSERT INTO card (company_id, label) VALUES (?, ?)", (company_id, label)).lastrowid


def first_card(db, company_id):
    """The card for a job if nobody chose one: the oldest one that is on the board. A company without a card gets one."""
    cards = db.execute("SELECT id FROM card WHERE company_id = ? ORDER BY id", (company_id,)).fetchall()
    visible = {card["id"] for card in all_cards(db)}
    for card in [card for card in cards if card["id"] in visible] or cards:
        return card["id"]
    return add_card(db, company_id)


def all_cards(db):
    """The cards on the board, with the name of their company. If all jobs of a card are in the trash, it is hidden too.

    A card that never had a job, or whose jobs were moved away, stays: you may be about to put something there.
    """
    return db.execute(
        """
        SELECT card.*, company.name AS company FROM card JOIN company ON company.id = card.company_id
        WHERE card.id IN (SELECT card_id FROM job WHERE deleted_on IS NULL)
           OR card.id NOT IN (SELECT card_id FROM job)
        ORDER BY card.id
        """
    ).fetchall()


def label_card(db, card_id, label):
    """Returns False if the card does not exist."""
    return db.execute("UPDATE card SET label = ? WHERE id = ?", (label or None, card_id)).rowcount == 1


def move_card(db, card_id, x, y):
    """Saves where the card lies on the board. Returns False if it does not exist."""
    return db.execute("UPDATE card SET x = ?, y = ? WHERE id = ?", (x, y, card_id)).rowcount == 1


def trash_card(db, card_id, today):
    """Puts the jobs of a card into the trash, the card hides with them. An empty card is deleted. Returns False if there is no such card."""
    if not any(card["id"] == card_id for card in all_cards(db)):
        return False
    moved = db.execute("UPDATE job SET deleted_on = ? WHERE card_id = ? AND deleted_on IS NULL", (today, card_id)).rowcount
    if not moved:
        delete_empty_card(db, card_id)
    return True


def delete_empty_card(db, card_id):
    """Does nothing if the card still has jobs, also in the trash. A company goes with its last card, unless it has a note."""
    db.execute("DELETE FROM card WHERE id = ? AND id NOT IN (SELECT card_id FROM job)", (card_id,))
    db.execute("DELETE FROM company WHERE id NOT IN (SELECT company_id FROM card) AND note IS NULL")


def rename_company(db, company_id, name):
    """If another company already has this name, both become one. Returns the ID that counts from now on, None if there is no such company."""
    if db.execute("SELECT 1 FROM company WHERE id = ?", (company_id,)).fetchone() is None:
        return None
    twin = db.execute("SELECT id FROM company WHERE name = ? COLLATE NOCASE AND id != ?", (name, company_id)).fetchone()
    if twin is None:
        db.execute("UPDATE company SET name = ? WHERE id = ?", (name, company_id))
        return company_id
    target = first_card(db, twin["id"])
    for card in db.execute("SELECT id, label FROM card WHERE company_id = ?", (company_id,)).fetchall():
        if card["label"]:    # you separated it on purpose, so it stays a card of its own
            db.execute("UPDATE card SET company_id = ? WHERE id = ?", (twin["id"], card["id"]))
            db.execute("UPDATE job SET company_id = ? WHERE card_id = ?", (twin["id"], card["id"]))
        else:    # also the jobs in the trash
            db.execute("UPDATE job SET company_id = ?, card_id = ? WHERE card_id = ?", (twin["id"], target, card["id"]))
    drop_empty_company(db, company_id, twin["id"])
    return twin["id"]


def change_company(db, job_id, name):
    """Moves one job to the company with this name. Returns False if there is no such job on the board."""
    job = db.execute("SELECT company_id FROM job WHERE id = ? AND deleted_on IS NULL", (job_id,)).fetchone()
    if job is None:
        return False
    company_id = find_or_add_company(db, name)
    return company_id == job["company_id"] or move_job(db, job_id, first_card(db, company_id))


def move_job(db, job_id, card_id):
    """Puts a job on another card, which may belong to another company. Returns False if one of the two is not on the board."""
    job = db.execute("SELECT company_id FROM job WHERE id = ? AND deleted_on IS NULL", (job_id,)).fetchone()
    card = db.execute("SELECT company_id FROM card WHERE id = ?", (card_id,)).fetchone()
    if job is None or card is None:
        return False
    db.execute("UPDATE job SET company_id = ?, card_id = ? WHERE id = ?", (card["company_id"], card_id, job_id))
    if card["company_id"] != job["company_id"]:
        drop_empty_company(db, job["company_id"], card["company_id"])
    return True


def drop_empty_company(db, company_id, successor_id):
    """Deletes the company if its last job has moved to the successor. Its note moves along, so nothing you wrote is lost."""
    if db.execute("SELECT 1 FROM job WHERE company_id = ?", (company_id,)).fetchone():
        return
    note = db.execute("SELECT note FROM company WHERE id = ?", (company_id,)).fetchone()["note"]
    if note:
        db.execute("UPDATE company SET note = COALESCE(note || char(10), '') || ? WHERE id = ?", (note, successor_id))
    db.execute("DELETE FROM card WHERE company_id = ?", (company_id,))
    db.execute("DELETE FROM company WHERE id = ?", (company_id,))


def add_job(db, company_id, facts, status, since):
    """Adds the job and its first status. Without a status it would be missing on the map.

    facts maps column names from JOB_FACTS to values. Whatever is missing stays empty.
    """
    # Only the fixed names from JOB_FACTS become part of the SQL text, the values go in through "?"
    columns = ", ".join(JOB_FACTS)
    marks = ", ".join("?" for _ in JOB_FACTS)
    job_id = db.execute(
        f"INSERT INTO job (company_id, card_id, {columns}) VALUES (?, ?, {marks})",
        (company_id, first_card(db, company_id), *(facts.get(name) for name in JOB_FACTS)),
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
    card_id = db.execute("SELECT card_id FROM job WHERE id = ?", (job_id,)).fetchone()["card_id"]
    # The foreign keys demand this order: first everything that points to the job, then the job itself
    db.execute("DELETE FROM document WHERE job_id = ?", (job_id,))
    db.execute("DELETE FROM job_shared_document WHERE job_id = ?", (job_id,))
    db.execute("DELETE FROM status_change WHERE job_id = ?", (job_id,))
    db.execute("DELETE FROM job WHERE id = ?", (job_id,))
    delete_empty_card(db, card_id)
    return True


def empty_old_trash(db, deleted_until):
    """Deletes everything for good that went into the trash on this day or earlier."""
    for job in trashed_jobs(db):
        if job["deleted_on"] <= deleted_until:
            delete_for_good(db, job["id"])
    db.execute("DELETE FROM area WHERE deleted_on <= ?", (deleted_until,))


def trash_document(db, document_id, today):
    """Hides the document. Returns False if it does not exist or is already in the trash."""
    return db.execute(
        "UPDATE document SET deleted_on = ? WHERE id = ? AND deleted_on IS NULL", (today, document_id)
    ).rowcount == 1


def restore_document(db, document_id):
    return db.execute(
        "UPDATE document SET deleted_on = NULL WHERE id = ? AND deleted_on IS NOT NULL", (document_id,)
    ).rowcount == 1


def trashed_documents(db):
    """Documents in the trash whose job is on the map. If the job is in the trash too, it has to come back first."""
    return db.execute(
        """
        SELECT document.id, document.path, document.deleted_on, job.title AS job, company.name AS company
        FROM document
        JOIN job ON job.id = document.job_id
        JOIN company ON company.id = job.company_id
        WHERE document.deleted_on IS NOT NULL AND job.deleted_on IS NULL
        ORDER BY document.deleted_on DESC, document.id DESC
        """
    ).fetchall()


def delete_document_for_good(db, document_id):
    """Deletes the entry of a document in the trash. Returns the path of its file, or None if there is no such document."""
    row = db.execute(
        "DELETE FROM document WHERE id = ? AND deleted_on IS NOT NULL RETURNING path", (document_id,)
    ).fetchone()
    return row["path"] if row else None


def delete_old_documents(db, deleted_until):
    """The same for everything that went into the trash on this day or earlier. Returns the paths."""
    rows = db.execute("DELETE FROM document WHERE deleted_on <= ? RETURNING path", (deleted_until,)).fetchall()
    return [row["path"] for row in rows]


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
    """Companies with at least one card on the board."""
    visible = {card["company_id"] for card in all_cards(db)}
    return [company for company in db.execute("SELECT id, name, note FROM company ORDER BY name") if company["id"] in visible]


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
    """The documents of a job that are not in the trash, sorted by kind, the newest of each kind first."""
    return db.execute(
        """
        SELECT * FROM document
        WHERE job_id = ? AND deleted_on IS NULL
        ORDER BY kind, added_on DESC, id DESC
        """,
        (job_id,),
    ).fetchall()


def any_path_of(db, job_id):
    """The path of any document of this job, even from the trash. It shows which folder the job already has."""
    row = db.execute("SELECT path FROM document WHERE job_id = ? LIMIT 1", (job_id,)).fetchone()
    return row["path"] if row else None


def document_by_id(db, document_id):
    return db.execute("SELECT * FROM document WHERE id = ?", (document_id,)).fetchone()


def add_shared_document(db, path, added_on):
    return db.execute("INSERT INTO shared_document (path, added_on) VALUES (?, ?)", (path, added_on)).lastrowid


def set_shared_document_path(db, document_id, path):
    db.execute("UPDATE shared_document SET path = ? WHERE id = ?", (path, document_id))


def set_document_path(db, document_id, path):
    db.execute("UPDATE document SET path = ? WHERE id = ?", (path, document_id))


def all_fingerprints(db):
    """Pairs of a table and a row with id, path and fingerprint, for all documents."""
    return [(table, row) for table in ("document", "shared_document") for row in db.execute(f"SELECT id, path, fingerprint FROM {table}")]


def set_fingerprint(db, table, document_id, value):
    assert table in ("document", "shared_document")
    db.execute(f"UPDATE {table} SET fingerprint = ? WHERE id = ?", (value, document_id))


def delete_unused_shared_document(db, document_id):
    """Returns False if a job lists the document as sent. Then it stays."""
    return db.execute(
        "DELETE FROM shared_document WHERE id = ? AND id NOT IN (SELECT shared_document_id FROM job_shared_document)", (document_id,)
    ).rowcount == 1


def all_shared_documents(db):
    return db.execute("SELECT * FROM shared_document ORDER BY added_on DESC, id DESC").fetchall()


def shared_document_by_id(db, document_id):
    return db.execute("SELECT * FROM shared_document WHERE id = ?", (document_id,)).fetchone()


def shared_documents_of(db, job_id):
    """The IDs of the shared documents that are ticked for this job."""
    rows = db.execute("SELECT shared_document_id FROM job_shared_document WHERE job_id = ?", (job_id,))
    return [row["shared_document_id"] for row in rows]


def include_shared_document(db, job_id, document_id, included):
    """Sets or removes the tick. Doing it twice changes nothing."""
    if included:
        db.execute(
            "INSERT INTO job_shared_document VALUES (?, ?) ON CONFLICT DO NOTHING", (job_id, document_id)
        )
    else:
        db.execute(
            "DELETE FROM job_shared_document WHERE job_id = ? AND shared_document_id = ?", (job_id, document_id)
        )


def record_sent(db, job_id, document_ids, shared_document_ids, today):
    """Ticks the documents and sets the status to sent. A job that is already further keeps its status."""
    for document_id in document_ids:
        mark_document(db, document_id, True)
    for document_id in shared_document_ids:
        include_shared_document(db, job_id, document_id, True)
    if history_of(db, job_id)[0]["status"] in ("idea", "ready", "paused"):
        add_status(db, job_id, "sent", today)


def add_suggestion(db, facts, today):
    """facts is JSON that was checked by Suggestion in facts.py."""
    return db.execute("INSERT INTO suggestion (created_on, facts) VALUES (?, ?)", (today, facts)).lastrowid


def all_suggestions(db):
    return db.execute("SELECT * FROM suggestion ORDER BY id").fetchall()


def delete_suggestion(db, suggestion_id):
    return db.execute("DELETE FROM suggestion WHERE id = ?", (suggestion_id,)).rowcount == 1


def forget_positions(db):
    """Afterwards the board calculates every place again."""
    with db:
        db.execute("UPDATE card SET x = NULL, y = NULL")


def all_areas(db):
    return db.execute("SELECT * FROM area WHERE deleted_on IS NULL ORDER BY id").fetchall()


def add_area(db, area):
    return db.execute(
        "INSERT INTO area (title, color, x, y, width, height) VALUES (:title, :color, :x, :y, :width, :height)", area
    ).lastrowid


def update_area(db, area_id, area):
    """Returns False if the area does not exist."""
    return db.execute(
        """
        UPDATE area SET title = :title, color = :color, x = :x, y = :y, width = :width, height = :height
        WHERE id = :id
        """,
        {**area, "id": area_id},
    ).rowcount == 1


def trash_area(db, area_id, today):
    """Hides only the area. The companies on it stay where they are."""
    return db.execute(
        "UPDATE area SET deleted_on = ? WHERE id = ? AND deleted_on IS NULL", (today, area_id)
    ).rowcount == 1


def trashed_areas(db):
    return db.execute("SELECT * FROM area WHERE deleted_on IS NOT NULL ORDER BY deleted_on DESC, id DESC").fetchall()


def restore_area(db, area_id):
    return db.execute(
        "UPDATE area SET deleted_on = NULL WHERE id = ? AND deleted_on IS NOT NULL", (area_id,)
    ).rowcount == 1


def delete_area_for_good(db, area_id):
    """Deletes an area, but only if it is in the trash."""
    return db.execute("DELETE FROM area WHERE id = ? AND deleted_on IS NOT NULL", (area_id,)).rowcount == 1
