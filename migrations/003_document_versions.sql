-- Tells versions of a document apart: when it was added and whether it is the one that was sent.
ALTER TABLE document ADD COLUMN added_on TEXT;                      -- YYYY-MM-DD, empty for older entries
ALTER TABLE document ADD COLUMN sent INTEGER NOT NULL DEFAULT 0;    -- 1 = this version went to the company
