/* "Prepare upload": chooses the PDFs for a job portal and marks them as sent. */

import { addedOn, fileName, newestBadge } from "./documents.js";
import { details, element, formatDate, iconButton, KIND, message, sectionTitle, STATUS } from "./elements.js";
import { showDetails } from "./job-details.js";
import { unfold } from "./panel.js";
import { jobs, load, request, sharedDocuments } from "./state.js";
import type { Job, JobDocument, StoredFile } from "./types.js";

/** Asks which PDFs the portal wants. The server copies them into the upload folder and opens it. */
export function showUploadChoice(job: Job) {
  const form = element("form", "", "");
  const save = element("button", "save", "Open upload folder");
  const sent = element("button", "second", "Mark as sent");
  sent.type = "button";
  sent.dataset.tip = "After the upload: ticks these documents and sets the status to Sent, with today's date";
  const newest: (StoredFile | undefined)[] = Object.keys(KIND).map(kind => job.documents.find(doc => doc.kind === kind));    // the newest come first
  const choice = <Doc extends StoredFile & Partial<JobDocument>>(icon: string, title: string, documents: Doc[], name: string, isChosen: (doc: Doc) => boolean) => documents.length ? [
    sectionTitle(icon, title),
    ...documents.map(doc => {
      const label = element("label", "choice", "");
      const box = Object.assign(document.createElement("input"), { type: "checkbox", name, value: String(doc.id), checked: isChosen(doc) });
      const about = element("div", "about", "");
      about.append(element("strong", "", fileName(doc)), element("span", "", addedOn(doc)));
      label.append(box, about);
      if (newest.includes(doc) && documents.filter(other => other.kind === doc.kind).length > 1) label.append(newestBadge());
      return label;
    }),
  ] : [];
  form.append(
    iconButton("close", "x-lg", "Cancel", () => showDetails(job)),
    element("h2", "", `Upload for “${job.title}”`),
    element("p", "", "The chosen PDFs replace the ones in your upload folder. There they get names without “v2” or “final”, the originals stay as they are."),
    ...choice("file-earmark-text", "Documents", job.documents, "documents", doc => newest.includes(doc)),
    ...choice("folder2-open", "Shared documents", sharedDocuments, "shared_documents", doc => job.shared_documents.includes(doc.id)),
    save, sent,
  );
  const update = () => { save.disabled = sent.disabled = !form.querySelector(":checked"); };
  const chosen = () => {
    const ids = (name: string) => new FormData(form).getAll(name).map(Number);
    return { documents: ids("documents"), shared_documents: ids("shared_documents") };
  };
  form.addEventListener("change", update);
  update();

  form.addEventListener("submit", async e => {
    e.preventDefault();
    save.disabled = true;
    const data = chosen();
    try {
      const { folder, opened } = await request<{ folder: string; opened: boolean }>(`/api/jobs/${job.id}/upload-folder`, "POST", data);
      const count = data.documents.length + data.shared_documents.length;
      const ready = count === 1 ? "1 PDF is ready" : `${count} PDFs are ready`;
      message.textContent = opened ? `${ready}. Drag from Finder into the portal.` : `${ready} in ${folder}`;
    } catch {
      message.textContent = "The upload folder was not filled. Does every file still exist, and is the server still running?";
    }
    update();
  });
  sent.addEventListener("click", async () => {
    sent.disabled = true;
    try {
      await request(`/api/jobs/${job.id}/sent`, "POST", chosen());
    } catch {
      message.textContent = "Nothing was marked. Is the server still running?";
      update();
      return;
    }
    await load();
    const updated = jobs.find(j => j.id === job.id)!;
    showDetails(updated);
    message.textContent = `The documents are ticked. Status: ${STATUS[updated.status]} since ${formatDate(updated.since)}.`;
  });
  details.replaceChildren(form);
  unfold(job);
  details.scrollTop = 0;
  save.focus();
}
