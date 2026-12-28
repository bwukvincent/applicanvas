"""Checks what a cover letter says about its job, and which PDFs end up at which job.

Usage: PYTHONPATH=src .venv/bin/python -m unittest discover tests
"""
import unittest

from applicanvas.recognize import job_from_subject, read_letter
from applicanvas.sorting import sort_files

SUBJECTS = {
    "Application for the internship Data Analytics from March 2027 (HER0042)": "Data Analytics",
    "Bewerbung um das Pflichtpraktikum Data Analytics & AI ab 1. März 2027 (HER0042)": "Data Analytics & AI",
    "Bewerbung als Werkstudentin Softwareentwicklung (m/w/d)": "Softwareentwicklung",
    "Betreff: Bewerbung auf die Stelle als Pflegefachkraft": "Pflegefachkraft",
    "Application for the position of Nurse, reference 123": "Nurse",
    "Initiativbewerbung": None,
}


def letter_file(name, company, job, reference=None, folder="", folder_names=None):
    return {"folder": folder, "name": name, "kind": "cover_letter", "letter": (company, job, reference), "folder_names": folder_names}


def file(name, kind="resume", folder=""):
    return {"folder": folder, "name": name, "kind": kind, "letter": None, "folder_names": None}


def summary(files):
    """{"Heron: Data": ["letter.pdf", "cv.pdf?"]}, the question mark means guessed. The unsorted ones are under None."""
    found = sort_files(files)
    result = {
        f"{job['company']}: {job['job']}": [files[entry["file"]]["name"] + ("" if entry["sure"] else "?") for entry in job["files"]]
        for job in found["jobs"]
    }
    return result | {None: [files[index]["name"] for index in found["unsorted"]]}


class ReadLetterTest(unittest.TestCase):
    def test_subjects(self):
        for subject, job in SUBJECTS.items():
            with self.subTest(subject):
                self.assertEqual(job_from_subject(subject), job)

    def test_address_and_subject(self):
        letter = "Robin Example\nrobin@example.org\nHeron Energy GmbH\nUlm\nApplication for the internship Data (HER0042)\nDear Ms Example,\nSeagull AG"
        self.assertEqual(read_letter(letter), ("Heron Energy", "Data", "HER0042"))

    def test_unclear_letters(self):
        self.assertEqual(read_letter("Heron Energy GmbH\nno salutation"), (None, None, None))
        self.assertEqual(read_letter("Heron Energy\nUlm\nDear Ms Example,"), (None, None, None))


class SortFilesTest(unittest.TestCase):
    def test_same_file_name_but_two_jobs(self):
        files = [letter_file("Heron-Letter.pdf", "Heron", "Data"), letter_file("Heron-Letter.pdf", "Heron", "Robots")]
        self.assertEqual(summary(files), {"Heron: Data": ["Heron-Letter.pdf"], "Heron: Robots": ["Heron-Letter.pdf"], None: []})

    def test_same_title_but_two_references(self):
        files = [letter_file("a.pdf", "Heron", "Data", "H1111"), letter_file("b.pdf", "Heron", "Data", "H2222")]
        self.assertEqual(summary(files), {"Heron: Data (H1111)": ["a.pdf"], "Heron: Data (H2222)": ["b.pdf"], None: []})

    def test_versions_of_one_letter_stay_together(self):
        files = [letter_file("old.pdf", "Heron", "Data"), letter_file("new.pdf", "HERON", "data", "H1111")]
        self.assertEqual(summary(files), {"Heron: Data": ["old.pdf", "new.pdf"], None: []})

    def test_resumes_are_guessed_or_left_open(self):
        files = [
            letter_file("a.pdf", "Heron", "Data"), letter_file("b.pdf", "Heron", "Robots"), letter_file("c.pdf", "Seagull Medtech", "AI"),
            file("CV_Heron_Robots.pdf"), file("CV_Heron.pdf"), file("CV_Seagull.pdf"), file("CV.pdf"),
        ]
        self.assertEqual(summary(files), {
            "Heron: Data": ["a.pdf"], "Heron: Robots": ["b.pdf", "CV_Heron_Robots.pdf?"], "Seagull Medtech: AI": ["c.pdf", "CV_Seagull.pdf?"],
            None: ["CV_Heron.pdf", "CV.pdf"],    # two jobs at Heron, so it asks
        })

    def test_one_folder_per_job(self):
        files = [
            letter_file("a.pdf", "Heron Energy", "Data & AI", folder="heron-data", folder_names=("Heron", "Data")),
            file("CV.pdf", folder="heron-data"), file("CV.pdf", folder="Boulder"),
        ]
        self.assertEqual(summary(files), {"Heron: Data": ["a.pdf", "CV.pdf"], "Boulder: ": ["CV.pdf"], None: []})

    def test_folders_that_are_no_job(self):
        files = [
            letter_file("a.pdf", "Heron", "Data", folder="Heron"), letter_file("b.pdf", "Heron", "Robots", folder="Heron"),
            file("CV_Heron_Data.pdf", folder="CVs"), file("grades.pdf", "certificate", folder="school"),
        ]
        self.assertEqual(summary(files), {"Heron: Data": ["a.pdf", "CV_Heron_Data.pdf?"], "Heron: Robots": ["b.pdf"], None: ["grades.pdf"]})


if __name__ == "__main__":
    unittest.main()
