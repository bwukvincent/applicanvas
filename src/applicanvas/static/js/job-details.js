/* The panel of a job: status, facts, documents. */

import { cardForm } from "./cards.js";
import { documentCard, includedRow, showUpload, uploadArea } from "./documents.js";
import {
  cardName, closeDetails, details, element, formatDate, iconButton, KIND, message, sectionTitle,
  STATUS,
} from "./elements.js";
import { showJobForm } from "./job-form.js";
import { showUploadChoice } from "./portal-upload.js";
import { cards, companies, jobs, load, request, sharedDocuments } from "./state.js";
import { trashJob } from "./trash.js";

export function shortStatus(job) {
  if (job.status !== "sent") return STATUS[job.status];
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(`${job.since}T00:00`)) / 86_400_000);
  return days < 1 ? "Sent today" : `Sent ${days} ${days === 1 ? "day" : "days"} ago`;
}

function statusSelect(job) {
  const field = element("label", "field", "Status");
  const select = document.createElement("select");
  for (const [value, text] of Object.entries(STATUS)) select.add(new Option(text, value, false, value === job.status));
  select.addEventListener("change", () => updateStatus(job, "status-changes", "POST", { status: select.value }));
  field.append(select);
  return field;
}

function undoRedoButtons(job) {
  const row = element("div", "undo-redo", "");
  const add = (action, status) => {
    const button = element("button", "", `${action} “${STATUS[status]}”`);
    button.addEventListener("click", () => updateStatus(job, `status-changes/${action.toLowerCase()}`, "POST"));
    row.append(button);
  };
  if (job.history.length > 1) add("Undo", job.status);    // the first status has to stay
  if (job.redo) add("Redo", job.redo.status);
  return row;
}

/** Changes, undoes or redoes the status, then shows what the server has actually saved. */
async function updateStatus(job, address, method, data) {
  const controls = details.querySelectorAll("select, .undo-redo button");
  controls.forEach(c => { c.disabled = true; });    // no second change while the first one is running
  try {
    await request(`/api/jobs/${job.id}/${address}`, method, data);
    await load();
    message.textContent = "";
    showDetails(jobs.find(j => j.id === job.id));
    details.querySelector("select").focus();
  } catch {
    details.querySelector("select").value = job.status;
    controls.forEach(c => { c.disabled = false; });
    message.textContent = "The status was not saved. Is the server still running?";
  }
}

export function showDetails(entry) {
  closeDetails();
  entry.button.classList.add("selected");
  const close = iconButton("close", "x-lg", "Close", closeDetails);
  details.replaceChildren(close);
  details.scrollTop = 0;

  if (jobs.includes(entry)) {
    details.append(
      iconButton("", "pencil", "Edit", () => showJobForm(entry)),
      iconButton("", "trash3", "Move to trash", () => trashJob(entry)),
    );
  }
  if (cards.includes(entry)) {
    const company = companies.find(c => c.id === entry.company_id);
    details.append(element("h2", "", cardName(entry)), element("p", "", company.note ?? ""), cardForm(entry));
  } else {
    details.append(
      element("h2", "", entry.title),
      element("p", "", `${entry.company}, ${entry.location ?? "location open"}`),
      element("p", "", `Start: ${entry.start_date ? formatDate(entry.start_date) : "open"}`),
    );
    // Empty facts are left out
    if (entry.salary) details.append(element("p", "", `Salary: ${entry.salary}`));
    if (entry.priority) details.append(element("p", "", `Priority: ${entry.priority}`));
    if (entry.contact) details.append(element("p", "", `Contact: ${entry.contact}`));
    if (entry.url) {
      const link = element("a", "", "Open posting");
      link.href = entry.url;
      link.target = "_blank";
      link.rel = "noreferrer";    // the other site does not learn where the click came from
      details.append(link);
    }
    details.append(statusSelect(entry), undoRedoButtons(entry));
    details.append(sectionTitle("file-earmark-text", "Documents"));
    const pages = element("div", "pages", "");
    for (const [kind, label] of Object.entries(KIND)) {
      const versions = entry.documents.filter(doc => doc.kind === kind);    // the server sends the newest first
      if (!versions.length) continue;
      const column = element("section", "", "");
      column.append(element("h4", "", label), ...versions.map((doc, i) => documentCard(entry, doc, i, versions.length)));
      pages.append(column);
    }
    details.append(pages);
    details.append(uploadArea(files => showUpload(entry, files)));
    if (sharedDocuments.length) {
      details.append(
        sectionTitle("folder2-open", "Shared documents"),
        ...sharedDocuments.map(doc => includedRow(entry, doc)),
      );
    }
    if (entry.documents.length || sharedDocuments.length) {
      const prepare = element("button", "save", "Prepare upload");
      prepare.dataset.tip = "Choose the PDFs for a job portal. They are put into one folder that opens in Finder.";
      prepare.addEventListener("click", () => showUploadChoice(entry));
      details.append(prepare);
    }
    for (const [title, text] of [
      ["Why it fits", entry.fit], ["Drawback", entry.drawback], ["Note", entry.note], ["Job description", entry.description],
    ]) {
      if (text) details.append(element("h3", "", title), element("p", "long", text));
    }
    const history = element("ul", "", "");
    for (const change of entry.history) history.append(element("li", "", `${formatDate(change.since)}: ${STATUS[change.status]}`));
    details.append(element("h3", "", "History"), history);
  }
  details.hidden = false;
}
