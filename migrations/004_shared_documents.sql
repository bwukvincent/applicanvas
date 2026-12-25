-- Documents that belong to no single job, such as grades. Each one is stored once.
CREATE TABLE shared_document (
    id        INTEGER PRIMARY KEY,
    path      TEXT NOT NULL,    -- relative to the data folder
    added_on  TEXT NOT NULL     -- YYYY-MM-DD
);

-- One row for every tick: this job got this document. A job can have many documents and a document many jobs.
CREATE TABLE job_shared_document (
    job_id              INTEGER NOT NULL REFERENCES job(id),
    shared_document_id  INTEGER NOT NULL REFERENCES shared_document(id),
    PRIMARY KEY (job_id, shared_document_id)    -- the same tick cannot exist twice
);
