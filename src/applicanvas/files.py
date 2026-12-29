"""Puts PDFs into the data folder. The database only learns the path afterwards."""
import re
import unicodedata
from collections import Counter


SPELLED_OUT = str.maketrans({
    "ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss", "ẞ": "SS", "æ": "ae", "Æ": "Ae", "ø": "oe", "Ø": "Oe", "ł": "l", "Ł": "L",
})


def clean(text):
    """Turns any text into a file name that every job portal accepts: "Notenübersicht" becomes "Notenuebersicht".

    Also no slashes, no leading dots, not too long.
    """
    text = unicodedata.normalize("NFC", text).translate(SPELLED_OUT)    # macOS may store ü as u and two dots, NFC joins them
    text = "".join(letter for letter in unicodedata.normalize("NFKD", text) if not unicodedata.combining(letter))    # é becomes e
    text = re.sub(r"[^A-Za-z0-9_ .()-]", "_", text).strip(" .")[:80].strip(" .")
    return text if re.search(r"[A-Za-z0-9]", text) else ""


def folder_name(text, default):
    """Keeps a name readable, "R&D / Robots" becomes "R&D - Robots". Only what a computer does not allow goes."""
    text = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "-", unicodedata.normalize("NFC", text))
    return text.strip(" .")[:80].strip(" .") or default


def new_job_folder(data_folder, company, title):
    """Creates a folder like "applications/Heron Energy/Automation Internship". The folder of another job is never reused."""
    parent = data_folder / "applications" / folder_name(company, "Company")
    parent.mkdir(parents=True, exist_ok=True)
    name = folder_name(title, "Job")
    for number in range(1, 1000):
        folder = parent / (name if number == 1 else f"{name} {number}")
        try:
            folder.mkdir()
            return folder
        except FileExistsError:
            continue
    raise OSError(f"Too many folders called {name}")


def free_paths(folder, file_name):
    """All names a PDF can get in this folder, the best one first: "resume.pdf", "resume-2.pdf" and so on."""
    stem = clean(re.sub(r"\.pdf$", "", file_name, flags=re.IGNORECASE)) or "document"
    return [folder / (f"{stem}.pdf" if number == 1 else f"{stem}-{number}.pdf") for number in range(1, 1000)]


def save_pdf(folder, file_name, data):
    """Saves a copy and returns its path. A second "resume.pdf" becomes "resume-2.pdf", nothing is overwritten."""
    for path in free_paths(folder, file_name):
        try:
            with path.open("xb") as file:    # x: fails if the file already exists
                file.write(data)
            return path
        except FileExistsError:
            continue
    raise OSError(f"Too many files called {file_name}")


def rename_pdf(path, file_name):
    """Gives the file a new name in the same folder and returns its path. Never replaces another file."""
    for new_path in free_paths(path.parent, file_name):
        if new_path == path:
            return path
        if not new_path.exists() or new_path.samefile(path):    # the same file: a Mac sees no difference between a.pdf and A.pdf
            return path.rename(new_path)
    raise OSError(f"Too many files called {file_name}")


# What people add to the end of a name to tell versions apart: "_v2", "-final", "_neu", " (1)", " copy"
VERSION = re.compile(r"(?:[ _-]+(?:v|version[ _-]?)\d+(?:\.\d+)*|[ _-]+(?:neu|new|final|copy|kopie)| ?\(\d+\))+$", re.IGNORECASE)


def name_without_version(path):
    """The name a company should see: "Letter_v2.pdf" becomes "Letter.pdf". A date at the end stays."""
    stem = VERSION.sub("", path.stem)
    numbered = re.fullmatch(r"(.+)-\d+", stem)
    if numbered and path.with_name(f"{numbered[1]}{path.suffix}").exists():    # "resume-2.pdf", named by save_pdf
        stem = numbered[1]
    return f"{stem or path.stem}{path.suffix}"


def fill_upload_folder(folder, paths):
    """Replaces the PDFs in the upload folder with copies of these files. The originals stay untouched.

    The copies lose what marks a version. Two versions of the same document keep it, otherwise you could not tell them apart.
    """
    names = [name_without_version(path) for path in paths]
    same = Counter(name.casefold() for name in names)
    files = [
        (name if same[name.casefold()] == 1 else path.name, path.read_bytes()) for name, path in zip(names, paths)
    ]    # read first: if one is missing, nothing is replaced
    folder.mkdir(exist_ok=True)
    for old in folder.glob("*.pdf"):
        old.unlink()
    for name, data in files:
        save_pdf(folder, name, data)
