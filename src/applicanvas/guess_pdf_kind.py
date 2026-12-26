RESUME_WORDS = ["lebenslauf", "resume", "lebens lauf"]        # ergänze selbst
LETTER_WORDS = ["anschreiben", "coverletter", "motivationsschreiben", "cover letter"]             # ergänze selbst

def guess_kind(filename):
    name = filename.lower().replace("_", " ").replace("-", " ").replace(".", " ")
    
    for word in RESUME_WORDS:
        if word in name:
            return "resume"
    if "cv" in name.split():
        return "resume"

    for word in LETTER_WORDS:
        if word in name:
            return "cover_letter"

    return "unknown"
