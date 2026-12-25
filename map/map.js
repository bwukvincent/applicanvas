const STATUS = {
  idea: "Idea", ready: "Ready to send", sent: "Sent", interview: "Interview",
  offer: "Offer", rejected: "Rejected", paused: "Paused",
};
const KIND = { cover_letter: "Cover letter", resume: "Resume", certificate: "Certificate" };

const map = document.getElementById("map");
const world = document.getElementById("world");
const details = document.getElementById("details");
const message = document.getElementById("message");

let companies = [];
let jobs = [];
let trash = { jobs: [], documents: [] };
let sharedDocuments = [];    // each one is stored once and can be ticked for many jobs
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
  [companies, jobs, trash, sharedDocuments] = await Promise.all(
    ["/api/companies", "/api/jobs", "/api/trash", "/api/shared-documents"].map(address => request(address)),
  );
  const inTrash = trash.jobs.length + trash.documents.length;
  document.getElementById("open-trash").textContent = inTrash ? `Trash (${inTrash})` : "Trash";
  build();
  place();
}

/* ---------- Arranging: the saved place, otherwise a calculated one ---------- */

const GRID = 24;    // distance between the dots, frames snap to them
const GAP = 2 * GRID;

/** Fills columns from the left: every frame goes to the column that is the shortest so far. */
function arrange() {
  if (!companies.length) return;
  const width = companies[0].button.offsetWidth;
  const area = companies.reduce((sum, c) => sum + (width + GAP) * (c.button.offsetHeight + GAP), 0);
  const count = Math.max(1, Math.round(Math.sqrt(area * 1.6) / (width + GAP)));    // about as wide as a screen
  const heights = Array(Math.min(count, companies.length)).fill(0);
  // In the order they were added, so that a new company does not push the others around
  for (const company of [...companies].sort((a, b) => a.id - b.id)) {
    const column = heights.indexOf(Math.min(...heights));
    const calculated = { x: column * (width + GAP), y: heights[column] };
    // Moved frames keep their column slot, otherwise all others would jump after every move
    heights[column] += Math.ceil((company.button.offsetHeight + GAP) / GRID) * GRID;
    company.place = company.x == null ? calculated : { x: company.x, y: company.y };
  }
}

/* ---------- Drawing ---------- */

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;    // textContent instead of innerHTML: text stays text and never becomes code
  return node;
}

/** Creates one frame for every company with a card for each of its jobs. */
function build() {
  world.replaceChildren();
  for (const company of companies) {
    company.button = element("section", "frame", "");
    const name = element("button", "name", company.name);
    name.addEventListener("click", () => showDetails(company));
    company.button.append(name);
    for (const job of jobs.filter(j => j.company_id === company.id)) {
      job.button = element("button", `job ${job.status}`, "");
      job.button.append(element("b", "", job.title), element("span", "", shortStatus(job)));
      job.button.addEventListener("click", () => showDetails(job));
      acceptFiles(job.button, files => showUpload(job, files));
      company.button.append(job.button);
    }
    makeMovable(company);
    world.append(company.button);
  }
}

/** Puts every frame in its place. */
function place() {
  arrange();
  for (const { button, place } of companies) {
    button.style.left = `${place.x}px`;
    button.style.top = `${place.y}px`;
  }
}

/* ---------- Moving frames ---------- */

const snap = value => Math.round(value / GRID) * GRID;

/** You can grab a frame anywhere, also on a card. A short click still opens what is under the mouse. */
function makeMovable(company) {
  const frame = company.button;
  let dragged = false;

  frame.addEventListener("pointerdown", down => {
    if (down.button !== 0) return;
    down.stopPropagation();    // otherwise the whole board would move as well
    const { place: from, x, y } = company;
    const moveBack = () => { company.x = x; company.y = y; place(); };
    dragged = false;

    // Listen on the whole window, because a fast mouse leaves the frame. "end" switches all three off again
    const end = new AbortController();
    const listen = (type, react) => addEventListener(type, e => {
      if (e.pointerId === down.pointerId) react(e);
    }, { signal: end.signal });

    listen("pointermove", e => {
      const dx = e.clientX - down.clientX, dy = e.clientY - down.clientY;
      if (!dragged && Math.hypot(dx, dy) < 6) return;    // a small tremble is still a click
      dragged = true;
      frame.classList.add("dragged");
      company.x = snap(from.x + dx / view.zoom);
      company.y = snap(from.y + dy / view.zoom);
      place();
    });
    listen("pointercancel", () => {
      end.abort();
      frame.classList.remove("dragged");
      moveBack();
    });
    listen("pointerup", async () => {
      end.abort();
      frame.classList.remove("dragged");
      if (!dragged) return;
      setTimeout(() => { dragged = false; });    // after the click that the browser reports now
      try {
        await request(`/api/companies/${company.id}/position`, "PUT", { x: company.x, y: company.y });
        message.textContent = "";
      } catch {
        moveBack();    // not saved, so do not pretend it was
        message.textContent = "The position was not saved. Is the server still running?";
      }
    });
  });
  // After dragging, the browser also reports a click. We catch it before it reaches a card.
  frame.addEventListener("click", e => { if (dragged) e.stopPropagation(); }, true);
}

/* ---------- Moving and zooming the view ---------- */

function applyView() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  // The dots move and zoom with the board. Zoomed out, only every fourth one is left
  const dots = GRID * view.zoom * (view.zoom < 0.5 ? 4 : 1);
  map.style.backgroundSize = `${dots}px ${dots}px`;
  map.style.backgroundPosition = `${view.x - dots / 2}px ${view.y - dots / 2}px`;
}

function zoomBy(factor, mouseX, mouseY) {
  const zoom = Math.min(2, Math.max(0.15, view.zoom * factor));
  const f = zoom / view.zoom;    // the point under the mouse should stay where it is
  view = { x: mouseX - (mouseX - view.x) * f, y: mouseY - (mouseY - view.y) * f, zoom };
  applyView();
}

function showAll() {
  if (!companies.length) return;
  const left = Math.min(...companies.map(c => c.place.x)) - GAP;
  const top = Math.min(...companies.map(c => c.place.y)) - GAP;
  const right = Math.max(...companies.map(c => c.place.x + c.button.offsetWidth)) + GAP;
  const bottom = Math.max(...companies.map(c => c.place.y + c.button.offsetHeight)) + GAP;
  const header = 76;    // room for the title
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
      details.append(element("h3", "", "Shared documents"), ...sharedDocuments.map(doc => includedRow(entry, doc)));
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

const fileName = doc => doc.path.split("/").pop();

/** File name with a link and the date it was added. */
function fileRow(doc, address) {
  const row = element("div", "document", "");
  const link = element("a", "", fileName(doc));
  link.href = `${address}/${doc.id}`;
  link.target = "_blank";
  row.append(link, element("span", "", doc.added_on ? `Added ${formatDate(doc.added_on)}` : "Date unknown"));
  return row;
}

/** Adds a checkbox to the row. save(checked) sends the change to the server. */
function addCheckbox(row, text, checked, save) {
  const box = Object.assign(document.createElement("input"), { type: "checkbox", checked });
  const label = element("label", "", text);
  label.prepend(box);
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

/** A document with its first page. The newest version is large, older ones are small below it. */
function documentCard(job, doc, index, count) {
  const row = fileRow(doc, "/documents");
  row.classList.add("page");
  row.classList.toggle("older", index > 0);
  const link = row.querySelector("a");
  link.title = fileName(doc);
  link.textContent = "";
  const picture = Object.assign(document.createElement("img"), { src: `/documents/${doc.id}/preview`, alt: "" });
  picture.addEventListener("error", () => picture.replaceWith(element("i", "", "No preview")));
  link.append(picture, fileName(doc));
  if (count > 1) {
    // The oldest version is A, so a letter never changes when a newer version is added
    const letter = String.fromCharCode(65 + count - 1 - index);
    row.prepend(element("strong", "", index === 0 ? `Version ${letter}, newest` : `Version ${letter}`));
  }
  addCheckbox(row, "Sent", Boolean(doc.sent), async sent => {
    await request(`/api/documents/${doc.id}/sent`, "PUT", { sent });
    doc.sent = sent;
  });
  const remove = element("button", "", "Remove");
  remove.addEventListener("click", async () => {
    remove.disabled = true;
    try {
      await request(`/api/documents/${doc.id}`, "DELETE");
    } catch {
      remove.disabled = false;
      message.textContent = "The document was not removed. Is the server still running?";
      return;
    }
    await load();
    showDetails(jobs.find(j => j.id === job.id));
    message.textContent = `“${fileName(doc)}” is in the trash. You can restore it there.`;
  });
  row.append(remove);
  return row;
}

/** A shared document inside a job. The tick belongs to this job only. */
function includedRow(job, doc) {
  const ticked = job.shared_documents.includes(doc.id);
  return addCheckbox(fileRow(doc, "/shared-documents"), "Included", ticked, async included => {
    await request(`/api/jobs/${job.id}/shared-documents/${doc.id}`, "PUT", { included });
    job.shared_documents = job.shared_documents.filter(id => id !== doc.id).concat(included ? doc.id : []);
  });
}

/** Makes an element react to files that are dragged onto it. */
function acceptFiles(target, onFiles) {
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
    onFiles([...e.dataTransfer.files]);
  });
}

function uploadArea(onFiles) {
  const area = element("label", "upload", "Drop PDFs here or click to choose");
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "application/pdf", multiple: true });
  input.addEventListener("change", () => onFiles([...input.files]));
  area.append(input);
  acceptFiles(area, onFiles);
  return area;
}

/** A guess from the file name, in English and German. You can change it before saving. */
function guessKind(name) {
  if (/cover|letter|anschreiben|motivation/i.test(name)) return "cover_letter";
  if (/resume|lebenslauf|(^|[^a-z])cv([^a-z]|$)/i.test(name)) return "resume";
  return "certificate";
}

function onlyPdfs(files) {
  const pdfs = files.filter(f => f.name.toLowerCase().endsWith(".pdf"));
  message.textContent = pdfs.length < files.length ? "Only PDF files are possible, the others were left out." : "";
  return pdfs;
}

/** Asks what each file is, then sends them one after the other. */
function showUpload(job, files) {
  const pdfs = onlyPdfs(files);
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

/* ---------- Shared documents ---------- */

function showSharedDocuments() {
  closeDetails();
  const close = element("button", "close", "Close");
  close.addEventListener("click", closeDetails);
  details.replaceChildren(
    close,
    element("h2", "", "Shared documents"),
    element("p", "", "Grades, enrollment and other proofs. Each file is stored once. Open a job to tick what you included there."),
    ...sharedDocuments.map(doc => {
      const count = jobs.filter(job => job.shared_documents.includes(doc.id)).length;
      const row = fileRow(doc, "/shared-documents");
      row.append(element("em", "", `${count} ${count === 1 ? "job" : "jobs"}`));
      return row;
    }),
    uploadArea(uploadShared),
  );
  details.hidden = false;
  details.scrollTop = 0;
}

async function uploadShared(files) {
  let failed = "";
  for (const file of onlyPdfs(files)) {
    try {
      await request(`/api/shared-documents?${new URLSearchParams({ name: file.name })}`, "POST", file);
    } catch {
      failed = file.name;
      break;
    }
  }
  if (failed) message.textContent = `“${failed}” was not saved. Is it a PDF under 25 MB, and is the server still running?`;
  try { await load(); } catch { return; }    // the message above already says what is wrong
  showSharedDocuments();
}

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
  if (!trash.jobs.length && !trash.documents.length) details.append(element("p", "", "The trash is empty."));
  if (trash.jobs.length) {
    details.append(element("h3", "", "Jobs"), ...trash.jobs.map(job =>
      trashRow(job.title, job.company, job.days_left, `/api/trash/jobs/${job.id}`)));
  }
  if (trash.documents.length) {
    details.append(element("h3", "", "Documents"), ...trash.documents.map(doc =>
      trashRow(fileName(doc), `${doc.company}: ${doc.job}`, doc.days_left, `/api/trash/documents/${doc.id}`)));
  }
  details.hidden = false;
  details.scrollTop = 0;
}

function trashRow(name, origin, daysLeft, address) {
  const row = element("section", "trashed", "");
  const days = Math.max(0, daysLeft);
  const restore = element("button", "", "Restore");
  const remove = element("button", "danger", "Delete for good");
  const act = async (target, method) => {
    restore.disabled = remove.disabled = true;
    try {
      await request(target, method);
      await load();
      message.textContent = "";
      showTrash();
    } catch {
      restore.disabled = remove.disabled = false;
      message.textContent = "That did not work. Is the server still running?";
    }
  };
  restore.addEventListener("click", () => act(`${address}/restore`, "POST"));
  remove.addEventListener("click", () => {
    if (confirm(`Delete “${name}” for good? This cannot be undone.`)) act(address, "DELETE");
  });
  row.append(element("b", "", name), element("p", "", `${origin}, ${days} ${days === 1 ? "day" : "days"} left`), restore, remove);
  return row;
}

/* ---------- Start ---------- */

document.getElementById("open-shared").addEventListener("click", showSharedDocuments);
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

// The height of a frame depends on the font, so arrange once more when it has arrived
load().then(() => document.fonts.ready).then(() => { place(); showAll(); }).catch(() => { message.textContent = "The data could not be loaded."; });
