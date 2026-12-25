"""Fills the database with invented jobs. Running it once is enough."""
from pathlib import Path

from database import add_company, add_document, add_job, add_status, all_jobs, connect

FOLDER = Path(__file__).parent / "sample_data"

COMPANIES = [
    ("Northlight Robotics", "No more than two applications at a time."),
    ("Heron Energy", "Usually answers within two weeks."),
    ("Boulder Software", "Small team, interviews directly with the developers."),
    ("Seagull Medtech", "Always hiring, no fixed deadline."),
    ("Thistleworks", "Family business, applications by email only."),
]

# Company, title, location, start date, subfolder, status history starting with the oldest
JOBS = [
    ("Northlight Robotics", "AI Assistants Internship", "Hamburg", "2027-03-01", "northlight-robotics",
     [("idea", "2026-12-10"), ("ready", "2026-12-21")]),
    ("Northlight Robotics", "Data Analysis Internship", "Hamburg", "2027-04-01", None,
     [("idea", "2026-12-20")]),
    ("Heron Energy", "Automation Internship", "Ulm", "2027-03-15", "heron-energy",
     [("idea", "2026-12-01"), ("ready", "2026-12-04"), ("sent", "2026-12-07")]),
    ("Boulder Software", "Product Management Internship", "Mainz", "2027-03-01", None,
     [("idea", "2026-11-20"), ("sent", "2026-11-27"), ("interview", "2026-12-15")]),
    ("Boulder Software", "Web Development Internship", "Mainz", "2027-04-01", None,
     [("idea", "2026-12-20")]),
    ("Seagull Medtech", "AI Imaging Internship", "Kiel", "2027-03-01", None,
     [("idea", "2026-12-01"), ("ready", "2026-12-04"), ("sent", "2026-12-07")]),
    ("Thistleworks", "Digitalization Internship", "Fulda", "2027-04-01", None,
     [("sent", "2026-11-25"), ("rejected", "2026-12-18")]),
]

db = connect(FOLDER)
if all_jobs(db):
    print("The sample data is already there.")
else:
    with db:    # all or nothing: if there is an error, nothing is saved
        company_ids = {name: add_company(db, name, note) for name, note in COMPANIES}
        for company, title, location, start_date, subfolder, history in JOBS:
            first, *later = history
            job_id = add_job(db, company_ids[company], title, location, start_date, *first)
            for status, since in later:
                add_status(db, job_id, status, since)
            if subfolder:
                add_document(db, job_id, "cover_letter", f"{subfolder}/cover-letter.pdf")
                add_document(db, job_id, "resume", f"{subfolder}/resume.pdf")
    print(f"Added {len(JOBS)} invented jobs.")
db.close()
