"""Checks which part of a folder name is the company.

Usage: PYTHONPATH=src .venv/bin/python -m unittest discover tests
"""
import unittest

from applicanvas.recognize import split_folder_name

LETTER = """Robin Example, Example Street 1, Hamburg
Heron-Energy GmbH
Data Analytics
Ulm, 2026
Application for the internship

Dear Ms Example,
I would like to join Seagull Medtech."""

EXPECTED = {
    "heron-energy-data-analytics": ("Heron-Energy", "Data Analytics"),    # written like in the letter
    "Heron Energy": ("Heron-Energy", ""),
    "Heron_Energy - AI Internship": ("Heron-Energy", "AI Internship"),
    "2026 Application Heron Energy": ("Heron-Energy", ""),
    "seagull-medtech-ai": None,    # only the address counts, not the text of the letter
    "her-data": None,              # whole words only
    "2026": None,
    "": None,
}


class SplitFolderNameTest(unittest.TestCase):
    def test_folder_names(self):
        for folder, found in EXPECTED.items():
            with self.subTest(folder):
                self.assertEqual(split_folder_name(folder, LETTER), found)

    def test_file_name_is_the_second_choice(self):
        self.assertEqual(split_folder_name("he-data-analytics", LETTER, "Letter_HE_Robin.pdf"), ("HE", "Data Analytics"))
        self.assertEqual(split_folder_name("heron-energy-data", LETTER, "Letter_Heron-Energy-Data.pdf"), ("Heron-Energy", "Data"))

    def test_letters_without_text(self):
        self.assertIsNone(split_folder_name("heron-energy", ""))    # a scan


if __name__ == "__main__":
    unittest.main()
