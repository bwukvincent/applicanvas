"""Fills the database with invented jobs. Running it once is enough.

Usage: python -m applicanvas.seed
"""
from applicanvas.database import add_company, add_document, add_job, add_status, all_jobs, connect, prepare
from applicanvas.folder import SAMPLE_DATA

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

# Further facts, only for some jobs: everything here is optional
DETAILS = {
    "AI Assistants Internship": {
        "url": "https://example.com/jobs/ai-assistants",
        "contact": "Robin Example, jobs@example.com",
        "salary": "2,100 € a month",
        "priority": 1,
        "description": "Tasks\n- Build assistants that answer questions about manuals\n- Test prototypes with the service team\n\n"
                       "Requirements\n- First experience with Python\n- Good English",
        "fit": "AI is the actual project here, not a side task.",
        "drawback": "Hamburg means moving.",
    },
    "Automation Internship": {"priority": 2, "note": "Ask about remote days."},
}

db = connect(SAMPLE_DATA)
prepare(db)
if all_jobs(db):
    print("The sample data is already there.")
else:
    with db:    # all or nothing: if there is an error, nothing is saved
        company_ids = {name: add_company(db, name, note) for name, note in COMPANIES}
        for company, title, location, start_date, subfolder, history in JOBS:
            first, *later = history
            facts = {"title": title, "location": location, "start_date": start_date, **DETAILS.get(title, {})}
            job_id = add_job(db, company_ids[company], facts, *first)
            for status, since in later:
                add_status(db, job_id, status, since)
            if subfolder:
                was_sent = any(status == "sent" for status, _ in history)
                for kind, name in [("cover_letter", "cover-letter.pdf"), ("resume", "resume.pdf")]:
                    add_document(db, job_id, kind, f"{subfolder}/{name}", history[0][1], was_sent)
    print(f"Added {len(JOBS)} invented jobs.")
db.close()
