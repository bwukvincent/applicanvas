"""Puts PDFs into the data folder. The database only learns the path afterwards."""
import re
import unicodedata


def clean(text):
    """Turns any text into a harmless file name: no slashes, no leading dots, not too long."""
    text = unicodedata.normalize("NFC", text)
    return re.sub(r"[^\w .()-]", "_", text).strip(" .")[:80].strip(" .")


def new_job_folder(data_folder, company, title):
    """Creates a folder like "heron-energy-automation-internship". Existing folders are never reused."""
    name = re.sub(r"[\W_]+", "-", clean(f"{company} {title}").lower()).strip("-") or "job"
    for number in range(1, 1000):
        folder = data_folder / (name if number == 1 else f"{name}-{number}")
        try:
            folder.mkdir()
            return folder
        except FileExistsError:
            continue
    raise OSError(f"Too many folders called {name}")


def save_pdf(folder, file_name, data):
    """Saves a copy and returns its path. A second "resume.pdf" becomes "resume-2.pdf", nothing is overwritten."""
    stem = clean(re.sub(r"\.pdf$", "", file_name, flags=re.IGNORECASE)) or "document"
    for number in range(1, 1000):
        path = folder / (f"{stem}.pdf" if number == 1 else f"{stem}-{number}.pdf")
        try:
            with path.open("xb") as file:    # x: fails if the file already exists
                file.write(data)
            return path
        except FileExistsError:
            continue
    raise OSError(f"Too many files called {stem}.pdf")
