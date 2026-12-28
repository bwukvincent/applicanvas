-- A company can have several cards on the board, for example one for the rejections or one for each city.
CREATE TABLE card (
    id          INTEGER PRIMARY KEY,
    company_id  INTEGER NOT NULL REFERENCES company(id),
    label       TEXT,    -- your own words below the name, such as "Rejected"
    x           REAL,    -- top left corner. Empty means: calculated
    y           REAL
);
-- Every company starts with one card in its old place. company.x and company.y are no longer used.
INSERT INTO card (company_id, x, y) SELECT id, x, y FROM company ORDER BY id;
ALTER TABLE job ADD COLUMN card_id INTEGER REFERENCES card(id);
UPDATE job SET card_id = (SELECT id FROM card WHERE card.company_id = job.company_id);
-- job.company_id and the company of its card must never contradict each other, so the database itself refuses that.
CREATE TRIGGER new_job_on_card_of_its_company BEFORE INSERT ON job
WHEN NEW.company_id IS NOT (SELECT company_id FROM card WHERE id = NEW.card_id)
BEGIN SELECT RAISE(ABORT, 'A job needs a card of its company'); END;
CREATE TRIGGER job_stays_on_card_of_its_company BEFORE UPDATE OF company_id, card_id ON job
WHEN NEW.company_id IS NOT (SELECT company_id FROM card WHERE id = NEW.card_id)
BEGIN SELECT RAISE(ABORT, 'A job needs a card of its company'); END;
