-- Trash: a job with a date here is hidden and gets deleted for good some time later.
ALTER TABLE job ADD COLUMN deleted_on TEXT;    -- YYYY-MM-DD, empty = not in the trash
