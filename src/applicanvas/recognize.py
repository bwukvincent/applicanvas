"""Recognizes what a PDF is, and which company a folder belongs to. In English and German, without a language model.

A kind is "cover_letter", "resume", "certificate" or "unknown". Unknown means: ask the person.
"""
import re
from unicodedata import normalize

from applicanvas.guess_pdf_kind import guess_kind


def kind_of(name, read_text):
    """read_text() is only called if the name does not tell, because opening a PDF takes longer."""
    kind = guess_kind(name)
    return kind if kind != "unknown" else kind_from_text(read_text())


SALUTATION = r"^(sehr geehrte|liebe[rs]? |guten tag|dear |to whom it may concern|(hallo|hello|hi)\b)"
# A letter to a company speaks of "I". A rejection starts the same way but speaks of "we"
FIRST_PERSON = r"\b(ich|mich|mir|meine[rnms]?|mein|I|my|me)\b"
RESUME_TITLE = r"^(lebenslauf|curriculum vitae|cv|resume|résumé)\b"
RESUME_HEADING = (
    r"^(berufserfahrung|praktische erfahrung(en)?|praxiserfahrung|erfahrung(en)?|beruflicher werdegang|werdegang|ausbildung"
    r"|bildungsweg|studium|schulbildung|kenntnisse|fähigkeiten|sprachen|sprachkenntnisse|edv-kenntnisse|projekte|interessen|hobbys"
    r"|ehrenamt|persönliche daten|profil|(work |professional )?experience|employment( history)?|education|(technical )?skills"
    r"|languages|projects|interests|volunteering|profile|summary|personal (details|information))\b"
)
CERTIFICATE_TITLE = (
    r"^(\w*zeugnis|\w*urkunde|\w*bescheinigung|zertifikat|notenspiegel|notenübersicht|leistungsübersicht"
    r"|certificate|transcript of records|letter of recommendation)\b"
)


def kind_from_text(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    short = [line for line in lines if len(line.split()) <= 5]    # headings are short, sentences are not

    def found(pattern, where):
        return {match[0].lower() for line in where if (match := re.match(pattern, line, re.I))}

    is_letter = bool(found(SALUTATION, lines)) and len(re.findall(FIRST_PERSON, text)) >= 3
    is_resume = len(found(RESUME_HEADING, short)) >= 3 or bool(found(RESUME_TITLE, short) and found(RESUME_HEADING, short))
    if is_letter and is_resume:
        return "unknown"    # probably everything in one file
    if is_letter:
        return "cover_letter"
    if is_resume:
        return "resume"
    return "certificate" if found(CERTIFICATE_TITLE, short[:12]) else "unknown"


GENERIC = {
    "bewerbung", "bewerbungen", "stelle", "praktikum", "pflichtpraktikum", "praxissemester", "werkstudent", "werkstudentin",
    "application", "applications", "job", "jobs", "internship", "position",
}


def split_folder_name(folder, letter, letter_name=""):
    """Splits "mercedes-benz-data-analytics" into the company and the job: ("Mercedes-Benz", "Data Analytics").

    The company is the longest beginning of the folder name that stands in one line above the salutation of the cover
    letter, where the address is. Second choice is the file name of the letter: the address says "Ernst & Young", the
    folder "ey-audit" and the file "Letter_EY.pdf". None if there is no such beginning.
    """
    folder, letter, letter_name = (normalize("NFC", text) for text in (folder, letter, letter_name))    # macOS stores ü as two characters
    words = list(re.finditer(r"[^\W_]+", folder))
    while words and (words[0][0].lower() in GENERIC or words[0][0].isdigit()):
        words.pop(0)    # "2026 Bewerbung Bosch" starts with Bosch
    address = re.split(SALUTATION, letter, maxsplit=1, flags=re.I | re.M)[0].splitlines()
    for lines in (address, [letter_name]):
        for count in range(len(words), 0, -1):
            start = r"[\W_]+".join(re.escape(word[0]) for word in words[:count])
            for line in lines:
                if match := re.search(rf"(?<![^\W_]){start}(?![^\W_])", line, re.I):
                    job = " ".join(folder[words[count - 1].end():].replace("_", " ").replace("-", " ").split())
                    return match[0], written_like(letter, job) if folder.islower() else job
    return None


def written_like(letter, job):
    """Turns "ki data analytics" into "KI Data Analytics" if the letter writes the words that way."""
    spelling = {}
    for word in re.findall(r"[^\W_]+", letter):
        spelling.setdefault(word.lower(), word)
    job = " ".join(spelling.get(word, word) for word in job.split())
    return job[:1].upper() + job[1:]
