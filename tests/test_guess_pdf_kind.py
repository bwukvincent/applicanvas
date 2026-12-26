"""Checks what guess_kind makes of file names.

Usage: PYTHONPATH=src .venv/bin/python -m unittest discover tests
"""
import unittest

from applicanvas.guess_pdf_kind import guess_kind

EXPECTED = {
    "Lebenslauf_Max.pdf": "resume",
    "MeinLebenslauf.pdf": "resume",
    "Resume.pdf": "resume",
    "CV.pdf": "resume",
    "Max_CV_2026.pdf": "resume",
    "Anschreiben_Firma.pdf": "cover_letter",
    "Motivationsschreiben.pdf": "cover_letter",
    "Cover_Letter.pdf": "cover_letter",
    "cover-letter.pdf": "cover_letter",
    "Cover Letter.pdf": "cover_letter",
    "CoverLetter.pdf": "cover_letter",
    "final_v2.pdf": "unknown",
    "Zeugnis.pdf": "unknown",
    # "cv" only counts as a whole word
    "Anschreiben_CVS_Health.pdf": "cover_letter",
    "Basic_v2.pdf": "unknown",
    "Rechnung_CVJM.pdf": "unknown",
    # Both in one file: the resume wins
    "Lebenslauf_und_Anschreiben.pdf": "resume",
    "CV_und_Anschreiben.pdf": "resume",
}


class GuessKindTest(unittest.TestCase):
    def test_file_names(self):
        for name, kind in EXPECTED.items():
            with self.subTest(name):    # reports every wrong name, not only the first one
                self.assertEqual(guess_kind(name), kind)


if __name__ == "__main__":
    unittest.main()
