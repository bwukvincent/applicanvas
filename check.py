"""Lists all jobs and reports documents whose file is gone.

Usage: python3 check.py [data folder]    default: sample_data
"""
import sys
from pathlib import Path

from database import all_jobs, connect, documents_of, prepare

folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "sample_data"
if not folder.is_dir():
    sys.exit(f"This folder does not exist: {folder}")

db = connect(folder)
prepare(db)
for job in all_jobs(db):
    print(f"\n{job['company']}: {job['title']} ({job['status']})")
    for document in documents_of(db, job["id"]):
        state = "ok     " if (folder / document["path"]).is_file() else "MISSING"
        print(f"  {state}  {document['path']}")
db.close()
