-- Jobs that a language model found in a posting. They wait here until you save or dismiss them.
CREATE TABLE suggestion (
    id          INTEGER PRIMARY KEY,
    created_on  TEXT NOT NULL,    -- YYYY-MM-DD
    facts       TEXT NOT NULL     -- JSON: only shown in the form and never searched, so columns would gain nothing
);
