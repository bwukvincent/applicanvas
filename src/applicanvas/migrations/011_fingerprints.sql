-- The SHA-256 of the file. If you rename a PDF in Finder, its content still tells which entry it belongs to.
-- Empty until the app has read the file.
ALTER TABLE document ADD COLUMN fingerprint TEXT;
ALTER TABLE shared_document ADD COLUMN fingerprint TEXT;
