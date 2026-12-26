"""Draws the first page of a PDF as a small picture."""
import io
from threading import Lock

import pypdfium2

WIDTH = 640    # pixels, twice the size on the page so that it stays sharp on a Mac screen
one_at_a_time = Lock()    # the library cannot draw two PDFs at once, but the server answers several requests in parallel


def first_page(file):
    """Returns the picture as PNG. Raises pypdfium2.PdfiumError if the PDF cannot be read."""
    picture = io.BytesIO()
    with one_at_a_time, pypdfium2.PdfDocument(file) as pdf:
        page = pdf[0]
        page.render(scale=WIDTH / page.get_width()).to_pil().save(picture, "PNG")
    return picture.getvalue()
