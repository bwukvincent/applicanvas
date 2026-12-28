"""Suggests which PDF belongs to which job, even if all of them lie in one folder.

A cover letter names its company and job itself, so letters make the jobs. Everything else is only assigned if its name
points to exactly one job, and then as a guess. The rest stays unsorted: a wrong job is worse than a question.
"""
import re
from unicodedata import normalize

from applicanvas.recognize import GENERIC, LEGAL_FORM, kind_of

# A folder with such a name collects documents, it is not a job
DOCUMENT_WORDS = {
    "cv", "cvs", "resume", "resumes", "lebenslauf", "lebensläufe", "anschreiben", "motivationsschreiben", "letter", "letters",
    "cover", "zeugnis", "zeugnisse", "certificate", "certificates", "dokumente", "documents", "unterlagen", "pdf", "pdfs",
    "and", "und", "alt", "old", "neu", "new", "final", "version", "copy", "kopie",
}
COMMON = GENERIC | DOCUMENT_WORDS | {"für", "for", "the", "der", "die", "das", "in", "im", "of", "bei", "at", "mit", "with", "als", "as"}


def words_of(text):
    """"MercedesBenz_CV-2027" becomes {"mercedes", "benz"}. Words that say nothing about a job are left out."""
    text = re.sub(r"(?<=[a-zäöüß])(?=[A-ZÄÖÜ])", " ", normalize("NFC", text))
    words = re.findall(r"[^\W\d_]+", re.sub(LEGAL_FORM, " ", text).lower())
    return {word for word in words if len(word) > 1 and word not in COMMON}


def same(text):
    return " ".join(re.findall(r"[^\W_]+", (text or "").lower()))


def sort_files(files):
    """Each file is a dict with "folder", "name", "kind", "letter" and "folder_names", oldest first.

    Returns {"jobs": [{"company", "job", "files": [{"file": index, "sure": bool}]}], "unsorted": [index]}.
    """
    files = with_references(files)
    jobs = {}
    unsorted = []
    folders = {}
    for index, file in enumerate(files):
        folders.setdefault(file["folder"], []).append(index)

    loose = folders.pop("", [])
    for folder, indexes in folders.items():
        if is_collection(folder, [files[index] for index in indexes]):
            loose += indexes
            continue
        company, job, key = names_of_folder(folder, [files[index] for index in indexes])
        entry = jobs.setdefault(key, {"company": company, "job": job, "reference": key[2], "files": []})
        entry["files"] += [{"file": index, "sure": True} for index in indexes]

    others = []
    for index in sorted(loose):
        company, job, reference = files[index]["letter"] or (None, None, None)
        if company and job:
            key = key_of(company, job, reference)
            entry = jobs.setdefault(key, {"company": company, "job": job, "reference": reference, "files": []})
            entry["files"].append({"file": index, "sure": True})
        else:
            others.append(index)

    for index in others:
        entry = best_job(files[index], jobs.values())
        if entry:
            entry["files"].append({"file": index, "sure": False})
        else:
            unsorted.append(index)

    for entry in jobs.values():
        entry["files"].sort(key=lambda found: found["file"])
        twins = [other for other in jobs.values() if key_of(other["company"], other["job"]) == key_of(entry["company"], entry["job"])]
        entry["title"] = f"{entry['job']} ({entry['reference']})" if len(twins) > 1 and entry["reference"] else entry["job"]
    return {
        "jobs": [{"company": entry["company"], "job": entry["title"], "files": entry["files"]} for entry in jobs.values()],
        "unsorted": unsorted,
    }


def with_references(files):
    """An older version of a letter may lack the reference number. If there is only one for this job, it is the same job."""
    known = {}
    for file in files:
        company, job, reference = file["letter"] or (None, None, None)
        if reference:
            known.setdefault(key_of(company, job), set()).add(reference)
    result = []
    for file in files:
        company, job, reference = file["letter"] or (None, None, None)
        references = known.get(key_of(company, job), set())
        if company and job and not reference and len(references) == 1:
            file = file | {"letter": (company, job, *references)}
        result.append(file)
    return result


def key_of(company, job, reference=None):
    return same(company), same(job), reference


def letter_keys(files):
    return {key_of(*file["letter"]) for file in files if file["letter"] and file["letter"][0] and file["letter"][1]}


def is_collection(folder, files):
    """"Cover letters", a folder of grades, or one with letters for several jobs."""
    kinds = {file["kind"] for file in files}
    if "certificate" in kinds and not kinds & {"cover_letter", "resume"}:
        return True
    words = re.findall(r"[^\W\d_]+", normalize("NFC", folder).lower())
    return all(word in GENERIC | DOCUMENT_WORDS for word in words) or kind_of(folder, str) != "unknown" or len(letter_keys(files)) > 1


def names_of_folder(folder, files):
    """The name of the folder counts first, because you chose it. The newest letter fills in what is missing."""
    letters = [file for file in files if file["letter"]]
    company = job = None
    for file in letters:
        if file["folder_names"]:
            company, job = file["folder_names"]
    from_letter = next((file["letter"] for file in reversed(letters) if file["letter"][0] and file["letter"][1]), None)
    if from_letter:
        if company is None:
            company, job = from_letter[:2]
        return company, job or from_letter[1], key_of(*from_letter)
    return company or folder, job or "", ("folder", folder, None)


def best_job(file, jobs):
    """The only job whose company stands in the file name. If there are several, the words of the job decide, else nobody."""
    words = words_of(file["name"].rsplit(".", 1)[0]) | words_of((file["letter"] or ("",))[0] or "")
    ranked = []
    for entry in jobs:
        company = len(words & words_of(entry["company"]))
        if company:
            ranked.append(((company, len(words & words_of(entry["job"]))), entry))
    ranked.sort(key=lambda pair: pair[0], reverse=True)
    if not ranked or len(ranked) > 1 and ranked[0][0] == ranked[1][0]:
        return None
    return ranked[0][1]
