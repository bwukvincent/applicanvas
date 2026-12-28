"""Checks renaming companies, putting them together and moving jobs between them.

Usage: PYTHONPATH=src .venv/bin/python -m unittest discover tests
"""
import tempfile
import unittest

from applicanvas.database import add_company, add_job, all_companies, all_jobs, change_company, connect, prepare, rename_company


class CompanyTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = connect(folder.name)
        self.addCleanup(self.db.close)
        prepare(self.db)
        self.heron = add_company(self.db, "Heron Energy", "Answers fast")
        self.typo = add_company(self.db, "heron-energy-ai", "Ask Robin")
        self.job = add_job(self.db, self.heron, {"title": "Data"}, "idea", "2026-12-01")
        self.other_job = add_job(self.db, self.typo, {"title": "AI"}, "idea", "2026-12-01")

    def board(self):
        return {(job["title"], job["company"]) for job in all_jobs(self.db)}

    def test_new_name(self):
        self.assertEqual(rename_company(self.db, self.typo, "Seagull"), self.typo)
        self.assertEqual(self.board(), {("Data", "Heron Energy"), ("AI", "Seagull")})

    def test_other_spelling_of_the_same_name(self):
        self.assertEqual(rename_company(self.db, self.heron, "HERON Energy"), self.heron)
        self.assertIn(("Data", "HERON Energy"), self.board())

    def test_name_of_another_company_puts_both_together(self):
        self.assertEqual(rename_company(self.db, self.typo, "heron energy"), self.heron)
        self.assertEqual(self.board(), {("Data", "Heron Energy"), ("AI", "Heron Energy")})
        self.assertEqual([c["note"] for c in all_companies(self.db)], ["Answers fast\nAsk Robin"])

    def test_unknown_company(self):
        self.assertIsNone(rename_company(self.db, 999, "Heron Energy"))

    def test_last_job_leaves(self):
        self.assertTrue(change_company(self.db, self.other_job, "Heron Energy"))
        self.assertEqual([c["name"] for c in all_companies(self.db)], ["Heron Energy"])

    def test_job_gets_its_own_company_again(self):
        change_company(self.db, self.other_job, "Heron Energy")
        self.assertTrue(change_company(self.db, self.other_job, "Seagull"))
        self.assertEqual(self.board(), {("Data", "Heron Energy"), ("AI", "Seagull")})

    def test_same_company_changes_nothing(self):
        self.assertTrue(change_company(self.db, self.job, "Heron Energy"))
        self.assertEqual(len(all_companies(self.db)), 2)

    def test_unknown_job(self):
        self.assertFalse(change_company(self.db, 999, "Heron Energy"))


if __name__ == "__main__":
    unittest.main()
