-- Areas you draw on the whiteboard yourself, such as "Send this week". They lie behind the company frames.
CREATE TABLE area (
    id      INTEGER PRIMARY KEY,
    title   TEXT NOT NULL,
    color   TEXT NOT NULL CHECK (color IN ('blue', 'yellow', 'green', 'purple', 'pink', 'gray')),
    x       REAL NOT NULL,    -- top left corner
    y       REAL NOT NULL,
    width   REAL NOT NULL,
    height  REAL NOT NULL
);
-- Which companies lie in an area is not stored. Their places already tell, and a second truth could contradict them.
