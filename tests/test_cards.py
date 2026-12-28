"""Checks cards: several for one company, moving jobs between them, and the step from the old database.

Usage: PYTHONPATH=src .venv/bin/python -m unittest discover tests
"""
import sqlite3
import tempfile
import unittest

from applicanvas import database
from applicanvas.database import (
    add_card, add_company, add_job, all_cards, all_companies, all_jobs, connect, delete_for_good, label_card, move_card, move_job,
    prepare, rename_company, restore_job, trash_card, trash_job,
)

TODAY = "2026-12-28"


class CardTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = connect(folder.name)
        self.addCleanup(self.db.close)
        prepare(self.db)
        self.heron = add_company(self.db, "Heron", None)
        self.data = add_job(self.db, self.heron, {"title": "Data"}, "idea", TODAY)
        self.ai = add_job(self.db, self.heron, {"title": "AI"}, "idea", TODAY)
        self.rejected = add_card(self.db, self.heron, "Rejected")

    def board(self):
        """{("Heron", None): {"Data", "AI"}}"""
        jobs = all_jobs(self.db)
        return {(card["company"], card["label"]): {job["title"] for job in jobs if job["card_id"] == card["id"]} for card in all_cards(self.db)}

    def test_second_card_starts_empty(self):
        self.assertEqual(self.board(), {("Heron", None): {"Data", "AI"}, ("Heron", "Rejected"): set()})
        self.assertEqual(len(all_companies(self.db)), 1)

    def test_move_there_and_back(self):
        self.assertTrue(move_job(self.db, self.ai, self.rejected))
        self.assertEqual(self.board(), {("Heron", None): {"Data"}, ("Heron", "Rejected"): {"AI"}})
        first = all_cards(self.db)[0]["id"]
        move_job(self.db, self.ai, first)
        self.assertEqual(self.board()["Heron", "Rejected"], set())    # an empty card waits for the next job

    def test_move_to_another_company(self):
        seagull = add_card(self.db, add_company(self.db, "Seagull", None))
        move_job(self.db, self.ai, seagull)
        self.assertEqual(self.board()["Seagull", None], {"AI"})
        move_job(self.db, self.data, seagull)
        self.assertEqual(self.board(), {("Seagull", None): {"Data", "AI"}})    # Heron has no job left

    def test_labeled_cards_stay_separate_when_companies_merge(self):
        move_job(self.db, self.ai, self.rejected)
        seagull = add_company(self.db, "Seagull", None)
        add_job(self.db, seagull, {"title": "Imaging"}, "idea", TODAY)
        self.assertEqual(rename_company(self.db, self.heron, "seagull"), seagull)
        self.assertEqual(self.board(), {("Seagull", None): {"Imaging", "Data"}, ("Seagull", "Rejected"): {"AI"}})

    def test_new_job_goes_to_the_first_card(self):
        add_job(self.db, self.heron, {"title": "Robots"}, "idea", TODAY)
        self.assertIn("Robots", self.board()["Heron", None])

    def test_trash_and_back(self):
        move_job(self.db, self.ai, self.rejected)
        self.assertTrue(trash_card(self.db, self.rejected, TODAY))
        self.assertEqual(self.board(), {("Heron", None): {"Data"}})
        restore_job(self.db, self.ai)
        self.assertEqual(self.board()["Heron", "Rejected"], {"AI"})
        trash_job(self.db, self.ai, TODAY)
        self.assertTrue(delete_for_good(self.db, self.ai))
        self.assertEqual(self.board(), {("Heron", None): {"Data"}})    # does not come back as an empty card

    def test_empty_card_is_deleted(self):
        self.assertTrue(trash_card(self.db, self.rejected, TODAY))
        self.assertFalse(trash_card(self.db, self.rejected, TODAY))
        self.assertEqual(self.board(), {("Heron", None): {"Data", "AI"}})

    def test_job_and_card_cannot_contradict(self):
        other = add_company(self.db, "Seagull", None)
        for change in (f"UPDATE job SET company_id = {other} WHERE id = {self.ai}", f"UPDATE job SET card_id = NULL WHERE id = {self.ai}"):
            with self.subTest(change), self.assertRaises(sqlite3.IntegrityError):
                self.db.execute(change)

    def test_unknown_ids(self):
        self.assertFalse(move_job(self.db, 999, self.rejected))
        self.assertFalse(move_job(self.db, self.ai, 999))
        self.assertFalse(label_card(self.db, 999, "x"))
        self.assertFalse(move_card(self.db, 999, 1, 2))


class MigrationTest(unittest.TestCase):
    def test_old_board_keeps_its_places(self):
        with tempfile.TemporaryDirectory() as folder:
            db = connect(folder)
            self.addCleanup(db.close)
            db.executescript(database.SCHEMA.read_text(encoding="utf-8"))
            for file in sorted(database.MIGRATIONS.glob("*.sql"))[:9]:
                db.executescript(file.read_text(encoding="utf-8") + f"PRAGMA user_version = {int(file.name[:3])};")
            db.executescript("""
                INSERT INTO company (id, name, x, y) VALUES (4, 'Heron', 24, 48), (9, 'Seagull', NULL, NULL);
                INSERT INTO job (id, company_id, title, deleted_on) VALUES (1, 4, 'Data', NULL), (2, 9, 'AI', NULL), (3, 9, 'Old', '2026-12-27');
                INSERT INTO status_change (job_id, status, since) VALUES (1, 'idea', '2026-12-01'), (2, 'idea', '2026-12-01'), (3, 'idea', '2026-12-01');
            """)
            prepare(db)
            self.assertEqual([(card["company"], card["x"], card["y"]) for card in all_cards(db)], [("Heron", 24, 48), ("Seagull", None, None)])
            self.assertEqual({(job["title"], job["company"]) for job in all_jobs(db)}, {("Data", "Heron"), ("AI", "Seagull")})
            self.assertEqual(db.execute("SELECT count(*) FROM job WHERE card_id IS NULL").fetchone()[0], 0)
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])


if __name__ == "__main__":
    unittest.main()
