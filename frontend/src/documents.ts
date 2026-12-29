/* Documents: how they look in a list, dropping PDFs, marking versions. */

import { makeDraggable, startCarrying } from "./drag.js";
import { details, element, field, formatDate, iconButton, KIND, message, symbol } from "./elements.js";
import { showDetails } from "./job-details.js";
import { unfold } from "./panel.js";
import { jobs, load, request } from "./state.js";
import { trashDocument } from "./trash.js";
import type { Job, JobDocument, Kind, SharedDocument, StoredFile } from "./types.js";

export const fileName = (doc: { path: string }) => doc.path.split("/").pop()!;

export const addedOn = (doc: StoredFile) => doc.added_on ? `Added ${formatDate(doc.added_on)}` : "Date unknown";

function fileLink(doc: StoredFile, address: string, text: string) {
  const link = element("a", "", text);
  link.href = `${address}/${doc.id}`;
  link.target = "_blank";
  return link;
}

/** A shared document in a list. The name is easier to read without "_" and ".pdf", the tooltip has the real one. */
export function sharedRow(doc: SharedDocument) {
  const row = element("div", "document", "");
  const sheet = element("div", "sheet", "");
  sheet.append(symbol("file-earmark-text"));
  const about = element("div", "about", "");
  const link = fileLink(doc, "/shared-documents", fileName(doc).replace(/\.pdf$/i, "").replaceAll("_", " "));
  link.dataset.tip = `Open ${fileName(doc)}`;
  about.append(link, element("span", "", addedOn(doc)));
  row.append(sheet, about);
  return row;
}

/** Adds a checkbox to the row. save(checked) sends the change to the server. */
function addCheckbox(row: HTMLElement, text: string, tip: string, checked: boolean, save: (checked: boolean) => Promise<void>) {
  const box = Object.assign(document.createElement("input"), { type: "checkbox", checked });
  const label = element("label", "", text);
  label.prepend(box);
  label.dataset.tip = tip;
  row.append(label);
  row.classList.toggle("ticked", checked);
  box.addEventListener("change", async () => {
    box.disabled = true;
    try {
      await save(box.checked);
      message.textContent = "";
    } catch {
      box.checked = !box.checked;    // not saved, so do not pretend it was
      message.textContent = "The mark was not saved. Is the server still running?";
    }
    row.classList.toggle("ticked", box.checked);
    box.disabled = false;
  });
  return row;
}

/** Marks the version to send, wherever several versions of a document stand next to each other. */
export function newestBadge() {
  const badge = element("b", "newest", "Newest");
  badge.prepend(symbol("star-fill"));
  return badge;
}

/** A paper plane, visible while the document is ticked. The tooltip says when you applied. If a newer version was there
    at that time, a clock stands next to the plane. newer: the versions that were added after this one. */
function sentMark(job: Job, doc: StoredFile, newer: StoredFile[]) {
  const sent = job.history.filter(change => change.status === "sent");
  const sentOn = sent.length === 1 ? sent[0].since : null;    // sent twice: nobody knows which time it was for this document
  const tip = [`The company received “${fileName(doc)}”.`];
  if (sentOn) tip.push(`You applied on ${formatDate(sentOn)}.`);
  const cameLater = newer.every(doc => sentOn && doc.added_on && doc.added_on > sentOn);
  if (newer.length) {
    tip.push(cameLater ? "The newer version came after that." : `There is a newer version${newer[0].added_on ? `, added on ${formatDate(newer[0].added_on)}` : ""}.`);
  }
  const mark = element("div", "sent-mark", "");
  mark.append(symbol("send-fill"));
  if (!cameLater) mark.append(symbol("clock-history"));
  mark.dataset.tip = tip.join(" ");
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", mark.dataset.tip);
  return mark;
}

/** A document with its first page. The newest version is large, older ones are small below it. */
export function documentCard(job: Job, doc: JobDocument, index: number, versions: JobDocument[]) {
  const count = versions.length;
  const row = element("div", "document page", "");
  row.classList.toggle("older", index > 0);
  const link = fileLink(doc, "/documents", "");
  link.dataset.tip = "Open the PDF";
  const picture = Object.assign(document.createElement("img"), { src: `/documents/${doc.id}/preview`, alt: "" });
  picture.addEventListener("error", () => picture.replaceWith(element("i", "", "No preview")));
  const preview = element("div", "preview", "");
  preview.append(picture, sentMark(job, doc, versions.slice(0, index)));
  link.append(preview, fileName(doc));
  row.append(link, element("span", "", addedOn(doc)));
  if (count > 1) {
    // The oldest version is A, so a letter never changes when a newer version is added
    const letter = String.fromCharCode(65 + count - 1 - index);
    row.prepend(element("strong", "", `Version ${letter}`));
    if (index === 0) row.prepend(newestBadge());
  }
  addCheckbox(row, "Sent", "This version went to the company", Boolean(doc.sent), async sent => {
    await request(`/api/documents/${doc.id}/sent`, "PUT", { sent });
    doc.sent = sent;
  });
  const remove = iconButton("", "trash3", "Move to trash", () => trashDocument(job, doc));
  makeDraggable(row, row, () => startCarrying(row, () => trashDocument(job, doc)));
  row.addEventListener("dragstart", e => e.preventDefault());    // the browser would drag the link instead
  row.append(remove);
  return row;
}

/** A shared document inside a job. The tick belongs to this job only. */
export function includedRow(job: Job, doc: SharedDocument) {
  const ticked = job.shared_documents.includes(doc.id);
  const row = sharedRow(doc);
  row.querySelector(".sheet")!.append(sentMark(job, doc, []));
  return addCheckbox(row, "Included", "This company received the document", ticked, async included => {
    await request(`/api/jobs/${job.id}/shared-documents/${doc.id}`, "PUT", { included });
    job.shared_documents = job.shared_documents.filter(id => id !== doc.id).concat(included ? doc.id : []);
  });
}

/** Makes an element react to files that are dragged onto it. */
export function acceptFiles(target: HTMLElement, onFiles: (files: File[]) => void) {
  const mark = (on: boolean) => target.classList.toggle("drop", on);
  target.addEventListener("dragover", e => {
    if (!e.dataTransfer!.types.includes("Files")) return;
    e.preventDefault();    // tells the browser: dropping is allowed here
    mark(true);
  });
  target.addEventListener("dragleave", () => mark(false));
  target.addEventListener("drop", e => {
    e.preventDefault();
    mark(false);
    onFiles([...e.dataTransfer!.files]);
  });
}

export function uploadArea(onFiles: (files: File[]) => void) {
  const area = element("label", "upload", "Drop PDFs here or click to choose");
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "application/pdf", multiple: true });
  input.addEventListener("change", () => onFiles([...input.files!]));
  area.append(input);
  acceptFiles(area, onFiles);
  return area;
}

/** What the server reads from a PDF. "letter" and "folder_names" hold the company and the job, only the sorting needs them. */
export interface Recognized { kind: Kind | null; letter: (string | null)[] | null; folder_names: string[] | null }

/** Asks the server what a PDF is. kind is null if it does not know, for example with a scan. You always have the last word.
    With the name of its folder, a cover letter also tells the company and the job. */
export async function recognize(file: File, folder?: string): Promise<Recognized> {
  const query = new URLSearchParams({ name: file.name, ...(folder && { folder }) });
  try {
    const found = await request<Omit<Recognized, "kind"> & { kind: Kind | "unknown" }>(`/api/recognize?${query}`, "POST", file);
    return { ...found, kind: found.kind === "unknown" ? null : found.kind };
  } catch {
    return { kind: null, letter: null, folder_names: null };    // too large or not a real PDF. Saving it will say so
  }
}

export function onlyPdfs(files: File[]) {
  const pdfs = files.filter(f => f.name.toLowerCase().endsWith(".pdf"));
  message.textContent = pdfs.length < files.length ? "Only PDF files are possible, the others were left out." : "";
  return pdfs;
}

/** Asks what each file is, then sends them one after the other. */
export async function showUpload(job: Job, files: File[]) {
  const pdfs = onlyPdfs(files);
  if (!pdfs.length) return;
  const found = await Promise.all(pdfs.map(file => recognize(file)));

  const form = element("form", "", "");
  const save = element("button", "save", pdfs.length === 1 ? "Save document" : `Save ${pdfs.length} documents`);
  const cancel = iconButton("close", "x-lg", "Cancel", () => showDetails(job));
  form.append(cancel, element("h2", "", `Add to “${job.title}”`));
  const rows = pdfs.map((file, i) => {
    const select = document.createElement("select");
    for (const [value, text] of Object.entries(KIND)) select.add(new Option(text, value));
    select.value = found[i].kind ?? "certificate";
    const row = field(file.name, select);
    form.append(row);
    return { file, select, row };
  });
  form.append(save);

  form.addEventListener("submit", async e => {
    e.preventDefault();
    save.disabled = true;
    while (rows.length) {
      const { file, select, row } = rows[0];
      const query = new URLSearchParams({ kind: select.value, name: file.name });
      try {
        await request(`/api/jobs/${job.id}/documents?${query}`, "POST", file);
      } catch {
        save.disabled = false;    // what is already saved has left the list, so nothing is sent twice
        message.textContent = `“${file.name}” was not saved. Is it a PDF under 25 MB, and is the server still running?`;
        return;
      }
      rows.shift();
      row.remove();
    }
    message.textContent = "";
    await load();
    showDetails(jobs.find(j => j.id === job.id)!);
  });
  details.replaceChildren(form);
  unfold(jobs.find(j => j.id === job.id)!);
  save.focus();
}
