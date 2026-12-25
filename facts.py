"""What a job consists of. The form, the server and every language model use the same rules.

The descriptions are written for language models: they are sent along and say what belongs into a field.
"""
from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator


class JobFacts(BaseModel):
    """Only the title is required, everything else may stay empty."""
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, description="Short job title, without the company and without (m/f/d)")
    location: str | None = None
    start_date: date | None = Field(default=None, description="Only if the posting names an exact day, otherwise put it into the note")
    # only http and https, so a click on it can never run code
    url: Annotated[HttpUrl | None, Field(description="Link to the posting")] = None
    contact: str | None = None
    salary: str | None = Field(default=None, description="As written in the posting")
    priority: int | None = Field(default=None, ge=1, description="Leave empty, the applicant decides this")
    description: str | None = Field(default=None, description="The full text of the posting in its own language, because links disappear")
    fit: str | None = Field(default=None, description="Your opinion: one or two sentences why it fits this applicant. Empty if you know nothing about them")
    drawback: str | None = Field(default=None, description="Your honest opinion: the biggest drawback for this applicant")
    note: str | None = Field(default=None, description="Duration, deadline, required documents and what is still unclear")

    @field_validator("*", mode="before")
    @classmethod
    def empty_means_none(cls, value):
        """A form sends empty fields as "". In the database, empty is always NULL."""
        return None if isinstance(value, str) and not value.strip() else value


class Suggestion(JobFacts):
    """A job from a posting, filled in by a language model. The user checks it before it is saved."""
    company: str = Field(min_length=1, description="Only the name, spelled like in list_jobs if it is already there")
