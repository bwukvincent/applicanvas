-- More facts about a job. All of them may stay empty (NULL).
ALTER TABLE job ADD COLUMN url TEXT;            -- link to the posting
ALTER TABLE job ADD COLUMN contact TEXT;
ALTER TABLE job ADD COLUMN salary TEXT;         -- text, because postings write "2,100 € a month" or "by agreement"
ALTER TABLE job ADD COLUMN priority INTEGER;    -- 1 = first choice
ALTER TABLE job ADD COLUMN description TEXT;    -- the posting itself, because links disappear
ALTER TABLE job ADD COLUMN fit TEXT;            -- why it fits
ALTER TABLE job ADD COLUMN drawback TEXT;
ALTER TABLE job ADD COLUMN note TEXT;
