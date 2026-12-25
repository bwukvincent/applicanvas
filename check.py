"""Lists all jobs and reports documents whose file is gone.

Usage: python3 check.py [data folder]    default: sample_data
"""
import sys
from pathlib import Path

from database import all_jobs, all_shared_documents, connect, documents_of, prepare

folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "sample_data"
if not folder.is_dir():
    sys.exit(f"This folder does not exist: {folder}")

db = connect(folder)
prepare(db)

def report(documents):
    for document in documents:
        state = "ok     " if (folder / document["path"]).is_file() else "MISSING"
        print(f"  {state}  {document['path']}")


for job in all_jobs(db):
    print(f"\n{job['company']}: {job['title']} ({job['status']})")
    report(documents_of(db, job["id"]))
print("\nShared documents")
report(all_shared_documents(db))
db.close()
