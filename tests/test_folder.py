"""Checks everything that touches your files: sorted folders, refreshing the board, and which originals may go to the trash.

Usage: PYTHONPATH=src .venv/bin/python -m unittest discover tests
"""
import tempfile
import unittest
from pathlib import Path
from unicodedata import normalize
from unittest.mock import patch

from applicanvas import originals
from applicanvas.database import add_company, add_document, add_job, add_shared_document, all_shared_documents, connect, documents_of, include_shared_document, prepare, trash_document
from applicanvas.files import clean, fill_upload_folder, new_job_folder, rename_pdf
from applicanvas.originals import find_copied, put_into_trash
from applicanvas.refresh import FolderEmpty, refresh, remember_contents

TODAY = "2026-12-28"


class FolderTest(unittest.TestCase):
    def setUp(self):
        place = tempfile.TemporaryDirectory()
        self.addCleanup(place.cleanup)
        self.root = Path(place.name).resolve()
        self.data = self.root / "data"
        self.data.mkdir()

    def write(self, path, content):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"%PDF-" + content)
        return path


class JobFolderTest(FolderTest):
    def test_names_stay_readable(self):
        folder = new_job_folder(self.data, "R&D / Heron", "Data: AI")
        self.assertEqual(folder.relative_to(self.data).as_posix(), "applications/R&D - Heron/Data- AI")
        self.assertEqual(new_job_folder(self.data, "R&D / Heron", "Data: AI").name, "Data- AI 2")

    def test_names_cannot_leave_the_folder(self):
        for company, title in (("..", ".."), ("../..", "/etc"), ("", "")):
            with self.subTest(company):
                folder = new_job_folder(self.data, company, title).resolve()
                self.assertEqual(folder.parents[1], self.data / "applications")


class FileNameTest(FolderTest):
    def test_only_simple_characters(self):
        for name, expected in {
            "Notenübersicht": "Notenuebersicht", "Zeugnis Größe ÄÖÜ": "Zeugnis Groesse AeOeUe", "Résumé Łukasz": "Resume Lukasz",
            "a/b:c": "a_b_c", "履歴書": "",
        }.items():
            for form in ("NFC", "NFD"):    # one character, or the letter and its dots, as a Mac may store it
                with self.subTest(name, form=form):
                    self.assertEqual(clean(normalize(form, name)), expected)

    def test_old_names_are_converted_for_the_upload(self):
        original = self.write(self.data / "shared-documents" / "Notenübersicht.pdf", b"1")
        fill_upload_folder(self.data / "upload", [original])
        self.assertEqual([file.name for file in (self.data / "upload").iterdir()], ["Notenuebersicht.pdf"])
        self.assertTrue(original.exists())

    def upload(self, *names):
        """The names in the upload folder after choosing these files. All of them lie in one folder."""
        fill_upload_folder(self.data / "upload", [self.write(self.data / "job" / name, name.encode()) for name in names])
        return sorted(file.name for file in (self.data / "upload").iterdir())

    def test_the_upload_hides_the_version(self):
        for name, expected in {
            "Letter_v2": "Letter", "Letter_2026-12-29_v2": "Letter_2026-12-29", "Letter_neu": "Letter", "CV-Final": "CV",
            "CV_v2_final": "CV", "CV Version 3": "CV", "CV (1)": "CV", "CV copy": "CV", "v2": "v2",
            "Letter_2026-12-29": "Letter_2026-12-29", "Certificate-2": "Certificate-2", "Bachelor_20262": "Bachelor_20262", "Renew": "Renew",
        }.items():
            with self.subTest(name):
                self.assertEqual(self.upload(f"{name}.pdf"), [f"{expected}.pdf"])
                self.assertTrue((self.data / "job" / f"{name}.pdf").exists())

    def test_two_versions_in_one_upload_stay_apart(self):
        self.assertEqual(self.upload("Letter.pdf", "Letter_v2.pdf"), ["Letter.pdf", "Letter_v2.pdf"])
        self.assertEqual(self.upload("Letter_v2.pdf", "letter_V3.pdf"), ["Letter_v2.pdf", "letter_V3.pdf"])

    def test_a_number_from_the_app_is_a_version_too(self):
        self.write(self.data / "job" / "CV_2026-12-29.pdf", b"first")
        self.assertEqual(self.upload("CV_2026-12-29-2.pdf"), ["CV_2026-12-29.pdf"])

    def test_rename_never_replaces_a_file(self):
        old = self.write(self.data / "old.pdf", b"mine")
        other = self.write(self.data / "Zertifikat.pdf", b"other")
        new = rename_pdf(old, "Zertifikat.pdf")
        self.assertEqual((new.name, new.read_bytes(), other.read_bytes()), ("Zertifikat-2.pdf", b"%PDF-mine", b"%PDF-other"))
        self.assertFalse(old.exists())
        self.assertEqual(rename_pdf(new, "Zertifikat-2"), new)


class RefreshTest(FolderTest):
    def setUp(self):
        super().setUp()
        self.db = connect(self.data)
        self.addCleanup(self.db.close)
        prepare(self.db)
        self.job = add_job(self.db, add_company(self.db, "Heron", None), {"title": "Data"}, "idea", TODAY)
        for name in ("Cover letter.pdf", "CV.pdf"):
            self.write(self.data / "heron" / name, name.encode())
            add_document(self.db, self.job, "resume", f"heron/{name}", TODAY)

    def paths(self):
        return {document["path"] for document in documents_of(self.db, self.job)}

    def test_nothing_changed(self):
        self.assertEqual(refresh(self.db, self.data, TODAY), {"added": [], "renamed": [], "removed": [], "unclear": [], "missing": []})

    def test_deleted_and_new_files(self):
        (self.data / "heron" / "CV.pdf").unlink()
        self.write(self.data / "heron" / "Resume 2027.pdf", b"new")
        self.write(self.data / "heron" / "scan.pdf", b"?")
        found = refresh(self.db, self.data, TODAY)
        self.assertEqual(found, {"added": ["heron/Resume 2027.pdf"], "renamed": [], "removed": ["heron/CV.pdf"], "unclear": ["heron/scan.pdf"], "missing": []})
        self.assertEqual(self.paths(), {"heron/Cover letter.pdf", "heron/Resume 2027.pdf"})

    def test_deleted_in_the_app_stays_deleted(self):
        trash_document(self.db, documents_of(self.db, self.job)[0]["id"], TODAY)
        before = self.paths()
        refresh(self.db, self.data, TODAY)
        self.assertEqual(self.paths(), before)

    def test_shared_documents(self):
        for name in ("Grades", "Old", "Sent"):
            add_shared_document(self.db, f"shared-documents/{name}.pdf", TODAY)
        ids = {document["path"]: document["id"] for document in all_shared_documents(self.db)}
        include_shared_document(self.db, self.job, ids["shared-documents/Sent.pdf"], True)
        self.write(self.data / "shared-documents" / "Grades.pdf", b"1")
        self.write(self.data / "shared-documents" / "Prüfungsordnung.pdf", b"2")
        self.assertEqual(refresh(self.db, self.data, TODAY), {
            "added": ["shared-documents/Prüfungsordnung.pdf"], "renamed": [], "removed": ["shared-documents/Old.pdf"], "unclear": [],
            "missing": ["shared-documents/Sent.pdf"],    # it was sent, so the board does not forget it
        })
        names = {document["path"].split("/")[1] for document in all_shared_documents(self.db)}
        self.assertEqual(names, {"Grades.pdf", "Prüfungsordnung.pdf", "Sent.pdf"})
        self.assertEqual(refresh(self.db, self.data, TODAY)["added"], [])

    def test_renamed_files_keep_their_entry(self):
        self.write(self.data / "shared-documents" / "Notenübersicht.pdf", b"grades")
        shared = add_shared_document(self.db, "shared-documents/Notenübersicht.pdf", "2026-12-12")
        include_shared_document(self.db, self.job, shared, True)
        remember_contents(self.db, self.data)
        ids = {document["id"] for document in documents_of(self.db, self.job)}
        for folder, old, new in (
            ("shared-documents", "Notenübersicht", "Notenuebersicht"),
            ("heron", "CV", "Lebenslauf neu"),
            ("heron", "Cover letter", "cover letter"),
        ):
            (self.data / folder / f"{old}.pdf").rename(self.data / folder / f"{new}.pdf")
        found = refresh(self.db, self.data, TODAY)
        self.assertEqual(sorted(found.pop("renamed")), ["heron/Lebenslauf neu.pdf", "heron/cover letter.pdf", "shared-documents/Notenuebersicht.pdf"])
        self.assertEqual(found, {"added": [], "removed": [], "unclear": [], "missing": []})
        self.assertEqual({document["id"] for document in documents_of(self.db, self.job)}, ids)
        document, = all_shared_documents(self.db)
        self.assertEqual((document["id"], document["path"], document["added_on"]), (shared, "shared-documents/Notenuebersicht.pdf", "2026-12-12"))

    def test_a_second_copy_is_not_a_renamed_file(self):
        remember_contents(self.db, self.data)
        self.write(self.data / "heron" / "Resume copy.pdf", (self.data / "heron" / "CV.pdf").read_bytes()[5:])
        found = refresh(self.db, self.data, TODAY)
        self.assertEqual((found["added"], found["renamed"]), (["heron/Resume copy.pdf"], []))

    def test_missing_folder_changes_nothing(self):
        (self.data / "heron").rename(self.root / "elsewhere")
        with self.assertRaises(FolderEmpty):
            refresh(self.db, self.data, TODAY)
        self.assertEqual(len(self.paths()), 2)


class OriginalsTest(FolderTest):
    def setUp(self):
        super().setUp()
        self.saved = [self.write(self.data / "copy.pdf", b"same")]
        (self.data / "applications.db").touch()
        self.mine = self.root / "mine"
        self.same = self.write(self.mine / "sub" / "letter.pdf", b"same")
        self.other = self.write(self.mine / "other.pdf", b"other")

    def test_only_identical_copies_are_found(self):
        self.assertEqual(find_copied(self.mine, self.data, self.saved), ([self.same], [self.other]))

    def test_data_folders_are_never_touched(self):
        board = self.write(self.mine / "old-board" / "heron" / "letter.pdf", b"same")
        (self.mine / "old-board" / "applications.db").touch()
        self.assertEqual(find_copied(self.mine, self.data, self.saved)[0], [self.same])
        self.assertEqual(find_copied(board.parent, self.data, self.saved), ([], []))
        self.assertEqual(find_copied(self.data, self.data, self.saved), ([], []))
        self.assertNotIn(self.saved[0], find_copied(self.root, self.data, self.saved)[0])

    def test_changed_files_stay(self):
        with patch.object(originals, "send2trash") as trash:
            self.write(self.same, b"changed since the search")
            self.assertEqual(put_into_trash([self.same], self.saved), 0)
            trash.assert_not_called()
            self.write(self.same, b"same")
            self.assertEqual(put_into_trash([self.same], self.saved), 1)
            trash.assert_called_once_with(self.same)


if __name__ == "__main__":
    unittest.main()
