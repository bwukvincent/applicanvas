/* The details of a job: status, documents, facts. For a card the form with its name. */

import { cardForm } from "./cards.js";
import { documentCard, includedRow, showUpload, uploadArea } from "./documents.js";
import { cardName, details, element, formatDate, iconButton, KIND, message, sectionTitle, STATUS, symbol } from "./elements.js";
import { showJobForm } from "./job-form.js";
import { closeDetails, isLarge, openJob } from "./panel.js";
import { showUploadChoice } from "./portal-upload.js";
import { cards, companies, jobs, load, request, sharedDocuments } from "./state.js";
import { trashJob } from "./trash.js";

export function shortStatus(job) {
  if (job.status !== "sent") return STATUS[job.status];
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(`${job.since}T00:00`)) / 86_400_000);
  return days < 1 ? "Sent today" : `Sent ${days} ${days === 1 ? "day" : "days"} ago`;
}

/** One button for each status, the current one has its color. */
function statusButtons(job) {
  const row = element("div", "statuses", "");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Status");
  for (const [value, text] of Object.entries(STATUS)) {
    const button = element("button", value, text);
    button.setAttribute("aria-pressed", value === job.status);
    if (value !== job.status) button.addEventListener("click", () => updateStatus(job, "status-changes", "POST", { status: value }));
    row.append(button);
  }
  return row;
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
  const controls = details.querySelectorAll(".statuses button, .undo-redo button");
  controls.forEach(c => { c.disabled = true; });    // no second change while the first one is running
  try {
    await request(`/api/jobs/${job.id}/${address}`, method, data);
    await load();
    message.textContent = "";
    showDetails(jobs.find(j => j.id === job.id));
    details.querySelector("[aria-pressed=true]").focus();
  } catch {
    controls.forEach(c => { c.disabled = false; });
    message.textContent = "The status was not saved. Is the server still running?";
  }
}

export function showDetails(entry) {
  if (cards.includes(entry)) showCard(entry);
  else showJob(entry);
}

function showCard(card) {
  closeDetails();
  card.button.classList.add("selected");
  const company = companies.find(c => c.id === card.company_id);
  details.replaceChildren(
    iconButton("close", "x-lg", "Close", closeDetails),
    element("h2", "", cardName(card)), element("p", "", company.note ?? ""), cardForm(card),
  );
  details.hidden = false;
  details.scrollTop = 0;
}

/** First a small popup with the essentials. Its arrow opens everything in the large window. */
function showJob(job) {
  if (isLarge(job)) showEverything(job);
  else showEssentials(job);
}

function headOf(job, ...buttons) {
  const title = element("div", "title", "");
  title.append(element("h2", "", job.title), element("p", "", `${job.company}, ${job.location ?? "location open"}`));
  const head = element("div", "head", "");
  head.append(title, ...buttons, iconButton("close", "x-lg", "Close", closeDetails));
  return head;
}

function showEssentials(job) {
  const pages = element("div", "pages", "");
  for (const [kind, label] of Object.entries(KIND)) {
    const versions = job.documents.filter(doc => doc.kind === kind);
    if (!versions.length) continue;
    const newest = element("section", "", "");
    newest.append(element("h4", "", label), documentCard(job, versions[0], 0, versions.length));
    pages.append(newest);
  }
  const foot = element("div", "foot", "");
  const included = element("span", "", `${job.shared_documents.length} included`);
  included.prepend(symbol("folder2-open"));
  included.dataset.tip = "Shared documents this company received";
  if (job.documents.length || sharedDocuments.length) foot.append(prepareButton(job), included);
  details.replaceChildren(
    headOf(job, iconButton("", "arrows-angle-expand", "Show everything", () => showEverything(job))),
    statusButtons(job), undoRedoButtons(job),
    pages.children.length ? pages : uploadArea(files => showUpload(job, files)), foot,
  );
  openJob(job, "popup");
}

function showEverything(job) {
  const columns = element("div", "columns", "");
  columns.append(documentsOf(job), aboutJob(job));
  const head = headOf(job,
    iconButton("", "pencil", "Edit", () => showJobForm(job)),
    iconButton("", "trash3", "Move to trash", () => trashJob(job)),
  );
  details.replaceChildren(head, statusButtons(job), undoRedoButtons(job), columns);
  openJob(job, "large");
}

function prepareButton(job) {
  const prepare = element("button", "save", "Prepare upload");
  prepare.dataset.tip = "Choose the PDFs for a job portal. They are put into one folder that opens in Finder.";
  prepare.addEventListener("click", () => showUploadChoice(job));
  return prepare;
}

/** The left column: every version of the PDFs that belong to this job. */
function documentsOf(job) {
  const column = element("section", "", "");
  const pages = element("div", "pages", "");
  for (const [kind, label] of Object.entries(KIND)) {
    const versions = job.documents.filter(doc => doc.kind === kind);    // the server sends the newest first
    if (!versions.length) continue;
    const group = element("section", "", "");
    group.append(element("h4", "", label), ...versions.map((doc, i) => documentCard(job, doc, i, versions.length)));
    pages.append(group);
  }
  column.append(sectionTitle("file-earmark-text", "Documents"), pages, uploadArea(files => showUpload(job, files)));
  return column;
}

/** The right column: shared documents, upload, facts and history. Empty facts are left out. */
function aboutJob(job) {
  const column = element("section", "", "");
  if (sharedDocuments.length) {
    column.append(sectionTitle("folder2-open", "Shared documents"), ...sharedDocuments.map(doc => includedRow(job, doc)));
  }
  if (job.documents.length || sharedDocuments.length) {
    column.append(prepareButton(job));
  }
  if (job.url) {
    const link = element("a", "", "Open posting");
    link.href = job.url;
    link.target = "_blank";
    link.rel = "noreferrer";    // the other site does not learn where the click came from
    column.append(link);
  }
  for (const [title, text] of [
    ["Start", job.start_date ? formatDate(job.start_date) : "Open"], ["Salary", job.salary], ["Priority", job.priority],
    ["Contact", job.contact], ["Why it fits", job.fit], ["Drawback", job.drawback], ["Note", job.note],
    ["Job description", job.description],
  ]) {
    if (text) column.append(element("h4", "", title), element("p", "long", text));
  }
  const history = element("ul", "", "");
  for (const change of job.history) history.append(element("li", "", `${formatDate(change.since)}: ${STATUS[change.status]}`));
  column.append(element("h4", "", "History"), history);
  return column;
}
