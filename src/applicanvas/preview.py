"""Reads PDFs: the first page as a small picture, the beginning as text."""
import io
from threading import Lock

import pypdfium2

WIDTH = 640    # pixels, twice the size on the page so that it stays sharp on a Mac screen
one_at_a_time = Lock()    # the library cannot work on two PDFs at once, but the server answers several requests in parallel


def first_page(file):
    """Returns the picture as PNG. Raises pypdfium2.PdfiumError if the PDF cannot be read."""
    picture = io.BytesIO()
    with one_at_a_time, pypdfium2.PdfDocument(file) as pdf:
        page = pdf[0]
        page.render(scale=WIDTH / page.get_width()).to_pil().save(picture, "PNG")
    return picture.getvalue()


def beginning(data, pages=2):
    """Returns the text of the first pages. It is empty for a scan, and for a file that cannot be read or has a password."""
    try:
        with one_at_a_time, pypdfium2.PdfDocument(data) as pdf:
            return "\n".join(pdf[number].get_textpage().get_text_range() for number in range(min(pages, len(pdf))))
    except pypdfium2.PdfiumError:
        return ""
