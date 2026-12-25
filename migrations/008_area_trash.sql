-- Trash for areas, works like job.deleted_on.
ALTER TABLE area ADD COLUMN deleted_on TEXT;    -- YYYY-MM-DD, empty = not in the trash
