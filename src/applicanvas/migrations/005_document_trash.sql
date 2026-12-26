-- Trash for single documents, works like job.deleted_on.
ALTER TABLE document ADD COLUMN deleted_on TEXT;    -- YYYY-MM-DD, empty = not in the trash
