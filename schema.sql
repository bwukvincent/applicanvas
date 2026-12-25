-- Bauplan der Datenbank. Die PDFs selbst liegen im Ordner, hier steht nur, wo.

CREATE TABLE IF NOT EXISTS firma (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE,         -- jede Firma gibt es nur einmal
    info  TEXT,
    x     REAL,                         -- Platz auf der Karte. Leer heißt: wird berechnet
    y     REAL
);

CREATE TABLE IF NOT EXISTS stelle (
    id        INTEGER PRIMARY KEY,
    firma_id  INTEGER NOT NULL REFERENCES firma(id),
    titel     TEXT NOT NULL,
    ort       TEXT,
    beginn    TEXT,                     -- Datum als JJJJ-MM-TT, dann sortiert es richtig
    status    TEXT NOT NULL DEFAULT 'idee'
              CHECK (status IN ('idee', 'bereit', 'raus', 'gespraech', 'zusage', 'absage', 'ruht')),
    x         REAL,                     -- wie bei firma
    y         REAL
);

CREATE TABLE IF NOT EXISTS dokument (
    id         INTEGER PRIMARY KEY,
    stelle_id  INTEGER NOT NULL REFERENCES stelle(id),
    art        TEXT NOT NULL CHECK (art IN ('anschreiben', 'lebenslauf', 'nachweis')),
    pfad       TEXT NOT NULL            -- ab dem Datenordner, z. B. nordlicht-robotik/Anschreiben.pdf
);
