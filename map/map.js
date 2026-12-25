const STATUS = {
  idea: "Idea", ready: "Ready to send", sent: "Sent", interview: "Interview",
  offer: "Offer", rejected: "Rejected", paused: "Paused",
};
const KIND = { cover_letter: "Cover letter", resume: "Resume", certificate: "Certificate" };

const map = document.getElementById("map");
const world = document.getElementById("world");
const lines = document.getElementById("lines");
const details = document.getElementById("details");
const message = document.getElementById("message");

let companies = [];
let jobs = [];
let trash = [];
let view = { x: 0, y: 0, zoom: 1 };    // which part of the map is visible

/* ---------- Talking to the server ---------- */

async function request(address, method = "GET", data) {
  const isFile = data instanceof File;
  const response = await fetch(address, {
    method,
    headers: data ? { "Content-Type": isFile ? "application/pdf" : "application/json" } : {},
    body: data && !isFile ? JSON.stringify(data) : data,
  });
  if (!response.ok) throw new Error(`${method} ${address}: ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function load() {
  [companies, jobs, trash] = await Promise.all(
    ["/api/companies", "/api/jobs", "/api/trash"].map(address => request(address)),
  );
  document.getElementById("open-trash").textContent = trash.length ? `Trash (${trash.length})` : "Trash";
  build();
  place();
}

/* ---------- Arranging: the saved place, otherwise a calculated one ---------- */

function arrange() {
  const groups = companies.map(company => ({ company, own: jobs.filter(j => j.company_id === company.id) }));
  // Every job gets a slot on the outer circle, and so does a company without jobs.
  const slots = groups.reduce((sum, g) => sum + Math.max(1, g.own.length), 0);
  const outer = Math.max(580, slots * 290 / (2 * Math.PI));    // large enough that nothing overlaps
  const inner = Math.max(310, outer * 0.5);
  const point = (slot, radius) => {
    const angle = 2 * Math.PI * slot / slots - Math.PI / 2;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  };

  let slot = 0;
  for (const { company, own } of groups) {
    const count = Math.max(1, own.length);
    const calculated = point(slot + (count - 1) / 2, inner);    // centered in front of its jobs
    company.place = company.x == null ? calculated : { x: company.x, y: company.y };
    own.forEach((job, i) => {
      const target = point(slot + i, outer);
      // Jobs you have not moved follow when you move their company.
      job.place = job.x == null
        ? { x: company.place.x + target.x - calculated.x, y: company.place.y + target.y - calculated.y }
        : { x: job.x, y: job.y };
    });
    slot += count;
  }
}

/* ---------- Drawing ---------- */

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;    // textContent instead of innerHTML: text stays text and never becomes code
  return node;
}

/** Creates one button and one line for every company and job. */
function build() {
  world.querySelectorAll(".node").forEach(node => node.remove());
  lines.replaceChildren();
  world.append(element("div", "node center", "Internship"));
  for (const entry of [...companies, ...jobs]) {
    const isCompany = companies.includes(entry);
    entry.line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    lines.append(entry.line);
    if (isCompany) {
      entry.button = element("button", "node company", entry.name);
    } else {
      entry.button = element("button", `node job ${entry.status}`, "");
      entry.button.append(element("b", "", entry.title), element("span", "", shortStatus(entry)));
    }
    entry.address = `/api/${isCompany ? "companies" : "jobs"}/${entry.id}/position`;
    makeMovable(entry);
    if (!isCompany) acceptFiles(entry.button, entry);
    entry.button.addEventListener("click", () => showDetails(entry));
    world.append(entry.button);
  }
}

/** Puts everything in its place. Runs on every mouse move, so it creates nothing new. */
function place() {
  arrange();
  const connect = (line, a, b) => line.setAttribute("d", `M${a.x} ${a.y}L${b.x} ${b.y}`);
  for (const entry of [...companies, ...jobs]) {
    entry.button.style.left = `${entry.place.x}px`;
    entry.button.style.top = `${entry.place.y}px`;
  }
  companies.forEach(c => connect(c.line, { x: 0, y: 0 }, c.place));
  jobs.forEach(j => connect(j.line, companies.find(c => c.id === j.company_id).place, j.place));
}

/* ---------- Moving cards ---------- */

function makeMovable(entry) {
  const button = entry.button;
  let start = null;
  let dragged = false;

  button.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.stopPropagation();    // otherwise the whole map would move as well
    button.setPointerCapture(e.pointerId);
    start = { mouseX: e.clientX, mouseY: e.clientY, place: entry.place, x: entry.x, y: entry.y };
    dragged = false;
  });
  button.addEventListener("pointermove", e => {
    if (!start) return;
    const dx = e.clientX - start.mouseX, dy = e.clientY - start.mouseY;
    if (!dragged && Math.hypot(dx, dy) < 6) return;    // a small tremble is still a click
    dragged = true;
    entry.x = start.place.x + dx / view.zoom;
    entry.y = start.place.y + dy / view.zoom;
    place();
  });
  button.addEventListener("pointerup", async () => {
    const before = start;
    start = null;
    if (!before || !dragged) return;
    try {
      await request(entry.address, "PUT", { x: entry.x, y: entry.y });
      message.textContent = "";
    } catch {
      entry.x = before.x;    // not saved, so do not pretend it was
      entry.y = before.y;
      place();
      message.textContent = "The position was not saved. Is the server still running?";
    }
  });
  button.addEventListener("pointercancel", () => {
    if (start && dragged) { entry.x = start.x; entry.y = start.y; place(); }
    start = null;
  });
  // After dragging, the browser also reports a click. We catch it here.
  button.addEventListener("click", e => { if (dragged) { e.stopImmediatePropagation(); dragged = false; } });
}

/* ---------- Moving and zooming the view ---------- */

function applyView() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
}

function zoomBy(factor, mouseX, mouseY) {
  const zoom = Math.min(2, Math.max(0.15, view.zoom * factor));
  const f = zoom / view.zoom;    // the point under the mouse should stay where it is
  view = { x: mouseX - (mouseX - view.x) * f, y: mouseY - (mouseY - view.y) * f, zoom };
  applyView();
}

function showAll() {
  const places = [{ x: 0, y: 0 }, ...companies.map(c => c.place), ...jobs.map(j => j.place)];
  const xs = places.map(p => p.x), ys = places.map(p => p.y);
  const left = Math.min(...xs) - 160, right = Math.max(...xs) + 160;
  const top = Math.min(...ys) - 90, bottom = Math.max(...ys) + 90;
  const header = 70;    // room for the title
  const zoom = Math.min(1.2, innerWidth / (right - left), (innerHeight - header) / (bottom - top));
  view = {
    x: innerWidth / 2 - (left + right) / 2 * zoom,
    y: header + (innerHeight - header) / 2 - (top + bottom) / 2 * zoom,
    zoom,
  };
  applyView();
}

map.addEventListener("pointerdown", e => { if (e.button === 0) map.setPointerCapture(e.pointerId); });
map.addEventListener("pointermove", e => {
  if (!map.hasPointerCapture(e.pointerId)) return;
  view.x += e.movementX;
  view.y += e.movementY;
  applyView();
});
map.addEventListener("wheel", e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);    // pinching
  else { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); }
}, { passive: false });

/* ---------- Details ---------- */

const formatDate = text => new Date(`${text}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function shortStatus(job) {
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

function closeDetails() {
  details.hidden = true;
  world.querySelector(".selected")?.classList.remove("selected");
}

function showDetails(entry) {
  closeDetails();
  entry.button.classList.add("selected");
  const close = element("button", "close", "Close");
  close.addEventListener("click", closeDetails);
  details.replaceChildren(close);
  details.scrollTop = 0;

  if (jobs.includes(entry)) {
    const edit = element("button", "edit", "Edit");
    edit.addEventListener("click", () => showJobForm(entry));
    const remove = element("button", "edit", "Delete");
    remove.addEventListener("click", () => moveToTrash(entry));
    details.append(edit, remove);
  }
  if (companies.includes(entry)) {
    details.append(element("h2", "", entry.name), element("p", "", entry.note ?? ""));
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
    details.append(element("h3", "", "Documents"));
    for (const [kind, label] of Object.entries(KIND)) {
      const versions = entry.documents.filter(doc => doc.kind === kind);    // the server sends the newest first
      if (versions.length) details.append(element("h4", "", label), ...versions.map(documentRow));
    }
    details.append(uploadArea(entry));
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

/* ---------- Adding and editing a job ---------- */

// Every field of the form: name in the database, label, type
const FACTS = [
  ["title", "Title", "text"],
  ["location", "Location", "text"],
  ["start_date", "Start date", "date"],
  ["url", "Link to the posting", "url"],
  ["description", "Job description", "textarea"],
  ["contact", "Contact", "text"],
  ["salary", "Salary", "text"],
  ["priority", "Priority (1 = first choice)", "number"],
  ["fit", "Why it fits", "textarea"],
  ["drawback", "Drawback", "textarea"],
  ["note", "Note", "textarea"],
];

function field(label, input) {
  const wrapper = element("label", "field", label);
  wrapper.append(input);
  return wrapper;
}

function factField([name, label, type], job) {
  const input = document.createElement(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") input.type = type;
  if (type === "number") input.min = 1;
  input.name = name;
  input.autocomplete = "off";
  input.required = name === "title";
  input.value = job?.[name] ?? "";
  return field(label, input);
}

/** The company field. The browser suggests known companies while you type, any other name is allowed too. */
function companyFields() {
  const suggestions = document.createElement("datalist");
  suggestions.id = "companies";
  suggestions.append(...companies.map(c => new Option(c.name, c.name)));
  const input = Object.assign(document.createElement("input"), { name: "company", autocomplete: "off", required: true });
  input.setAttribute("list", "companies");
  const hint = element("p", "hint", "");
  hint.setAttribute("role", "status");
  input.addEventListener("input", () => {
    const name = input.value.trim();
    const known = companies.some(c => c.name.toLowerCase() === name.toLowerCase());
    hint.textContent = name && !known ? `“${name}” is new and will be added to your companies.` : "";
  });
  return [field("Company", input), suggestions, hint];
}

function statusField() {
  const select = Object.assign(document.createElement("select"), { name: "status" });
  for (const [value, text] of Object.entries(STATUS)) select.add(new Option(text, value));
  return field("Status", select);
}

/** Without a job the form adds a new one, with a job it edits that one. */
function showJobForm(job) {
  closeDetails();
  const form = element("form", "", "");
  const save = element("button", "save", "Save job");
  const cancel = element("button", "close", "Cancel");
  cancel.type = "button";    // otherwise it would submit the form
  cancel.addEventListener("click", () => job ? showDetails(job) : closeDetails());

  form.append(cancel, element("h2", "", job ? "Edit job" : "Add job"));
  if (!job) form.append(...companyFields(), statusField());
  form.append(...FACTS.map(fact => factField(fact, job)), save);

  form.addEventListener("submit", async e => {
    e.preventDefault();    // stay on the page instead of loading a new one
    save.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    let id = job?.id;
    try {
      if (job) await request(`/api/jobs/${id}`, "PUT", data);
      else ({ id } = await request("/api/jobs", "POST", data));
    } catch {
      save.disabled = false;    // the form stays open, nothing you typed is lost
      message.textContent = "The job was not saved. Is the link complete (https://…), and is the server still running?";
      return;
    }
    message.textContent = "";
    await load();
    if (!job) showAll();
    showDetails(jobs.find(j => j.id === id));
  });
  details.replaceChildren(form);
  details.hidden = false;
  details.scrollTop = 0;
  form.querySelector("input").focus();
}

/* ---------- Adding documents ---------- */

function documentRow(doc) {
  const row = element("div", "document", "");
  row.classList.toggle("sent", Boolean(doc.sent));
  const link = element("a", "", doc.path.split("/").pop());
  link.href = `/documents/${doc.id}`;
  link.target = "_blank";
  const added = element("span", "", doc.added_on ? `Added ${formatDate(doc.added_on)}` : "Date unknown");

  const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: Boolean(doc.sent) });
  const label = element("label", "", "Sent");
  label.prepend(box);
  box.addEventListener("change", async () => {
    box.disabled = true;
    try {
      await request(`/api/documents/${doc.id}/sent`, "PUT", { sent: box.checked });
      doc.sent = box.checked;
      message.textContent = "";
    } catch {
      box.checked = Boolean(doc.sent);    // not saved, so do not pretend it was
      message.textContent = "The mark was not saved. Is the server still running?";
    }
    row.classList.toggle("sent", box.checked);
    box.disabled = false;
  });
  row.append(link, added, label);
  return row;
}

/** Makes an element react to files that are dragged onto it. */
function acceptFiles(target, job) {
  const mark = on => target.classList.toggle("drop", on);
  target.addEventListener("dragover", e => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();    // tells the browser: dropping is allowed here
    mark(true);
  });
  target.addEventListener("dragleave", () => mark(false));
  target.addEventListener("drop", e => {
    e.preventDefault();
    mark(false);
    showUpload(job, [...e.dataTransfer.files]);
  });
}

function uploadArea(job) {
  const area = element("label", "upload", "Drop PDFs here or click to choose");
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "application/pdf", multiple: true });
  input.addEventListener("change", () => showUpload(job, [...input.files]));
  area.append(input);
  acceptFiles(area, job);
  return area;
}

/** A guess from the file name, in English and German. You can change it before saving. */
function guessKind(name) {
  if (/cover|letter|anschreiben|motivation/i.test(name)) return "cover_letter";
  if (/resume|lebenslauf|(^|[^a-z])cv([^a-z]|$)/i.test(name)) return "resume";
  return "certificate";
}

/** Asks what each file is, then sends them one after the other. */
function showUpload(job, files) {
  const pdfs = files.filter(f => f.name.toLowerCase().endsWith(".pdf"));
  message.textContent = pdfs.length < files.length ? "Only PDF files are possible, the others were left out." : "";
  if (!pdfs.length) return;

  closeDetails();
  job.button.classList.add("selected");
  const form = element("form", "", "");
  const save = element("button", "save", pdfs.length === 1 ? "Save document" : `Save ${pdfs.length} documents`);
  const cancel = element("button", "close", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => showDetails(job));
  form.append(cancel, element("h2", "", `Add to “${job.title}”`));
  const rows = pdfs.map(file => {
    const select = document.createElement("select");
    for (const [value, text] of Object.entries(KIND)) select.add(new Option(text, value));
    select.value = guessKind(file.name);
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
    showDetails(jobs.find(j => j.id === job.id));
  });
  details.replaceChildren(form);
  details.hidden = false;
  details.scrollTop = 0;
  save.focus();
}

// A file dropped next to a job must not replace the whole page
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => e.preventDefault());

/* ---------- Trash ---------- */

/** No question first: the job can be restored. */
async function moveToTrash(job) {
  try {
    await request(`/api/jobs/${job.id}`, "DELETE");
    closeDetails();
    await load();
    message.textContent = `“${job.title}” is in the trash. You can restore it there.`;
  } catch {
    message.textContent = "The job was not deleted. Is the server still running?";
  }
}

function showTrash() {
  closeDetails();
  const close = element("button", "close", "Close");
  close.addEventListener("click", closeDetails);
  details.replaceChildren(close, element("h2", "", "Trash"));
  if (!trash.length) details.append(element("p", "", "The trash is empty."));

  for (const job of trash) {
    const row = element("section", "trashed", "");
    const days = Math.max(0, job.days_left);
    const restore = element("button", "", "Restore");
    const remove = element("button", "danger", "Delete for good");
    const act = async (address, method) => {
      restore.disabled = remove.disabled = true;
      try {
        await request(address, method);
        await load();
        message.textContent = "";
        showTrash();
      } catch {
        restore.disabled = remove.disabled = false;
        message.textContent = "That did not work. Is the server still running?";
      }
    };
    restore.addEventListener("click", () => act(`/api/trash/${job.id}/restore`, "POST"));
    remove.addEventListener("click", () => {
      if (confirm(`Delete “${job.title}” for good? This cannot be undone.`)) act(`/api/trash/${job.id}`, "DELETE");
    });
    row.append(
      element("b", "", job.title),
      element("p", "", `${job.company}, ${days} ${days === 1 ? "day" : "days"} left`),
      restore, remove,
    );
    details.append(row);
  }
  details.hidden = false;
  details.scrollTop = 0;
}

/* ---------- Start ---------- */

document.getElementById("open-trash").addEventListener("click", showTrash);

document.getElementById("add-job").addEventListener("click", () => showJobForm());

document.getElementById("show-all").addEventListener("click", showAll);
document.getElementById("rearrange").addEventListener("click", async () => {
  if (!confirm("Forget all positions you chose and rearrange everything?")) return;
  try {
    await request("/api/positions", "DELETE");
    closeDetails();
    await load();
    showAll();
  } catch {
    message.textContent = "That did not work. Is the server still running?";
  }
});
addEventListener("keydown", e => { if (e.key === "Escape") closeDetails(); });

load().then(showAll).catch(() => { message.textContent = "The data could not be loaded."; });
