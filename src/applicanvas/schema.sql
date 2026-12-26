-- First version of the database. Later changes are in migrations/, so that existing data survives them.
-- The PDFs stay in the folder, this only stores where they are.

CREATE TABLE IF NOT EXISTS company (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE,         -- every company exists only once
    note  TEXT,
    x     REAL,                         -- place on the map. Empty means: calculated
    y     REAL
);

CREATE TABLE IF NOT EXISTS job (
    id          INTEGER PRIMARY KEY,
    company_id  INTEGER NOT NULL REFERENCES company(id),
    title       TEXT NOT NULL,
    location    TEXT,
    start_date  TEXT,                   -- YYYY-MM-DD, so that text sorts like dates
    x           REAL,                   -- same as in company
    y           REAL
);

-- History: one row per change. The current status is always the latest row
-- that has not been undone.
CREATE TABLE IF NOT EXISTS status_change (
    id      INTEGER PRIMARY KEY,
    job_id  INTEGER NOT NULL REFERENCES job(id),
    status  TEXT NOT NULL
            CHECK (status IN ('idea', 'ready', 'sent', 'interview', 'offer', 'rejected', 'paused')),
    since   TEXT NOT NULL,              -- YYYY-MM-DD
    undone  INTEGER NOT NULL DEFAULT 0  -- 1 = hidden by undo, redo sets it back to 0
);

CREATE TABLE IF NOT EXISTS document (
    id      INTEGER PRIMARY KEY,
    job_id  INTEGER NOT NULL REFERENCES job(id),
    kind    TEXT NOT NULL CHECK (kind IN ('cover_letter', 'resume', 'certificate')),
    path    TEXT NOT NULL               -- relative to the data folder, e.g. northlight-robotics/resume.pdf
);
