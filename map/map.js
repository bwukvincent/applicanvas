const STATUS = {
  idea: "Idea", ready: "Ready to send", sent: "Sent", interview: "Interview",
  offer: "Offer", rejected: "Rejected", paused: "Paused",
};
const KIND = { cover_letter: "cover letter", resume: "resume", certificate: "certificate" };

const map = document.getElementById("map");
const world = document.getElementById("world");
const lines = document.getElementById("lines");
const details = document.getElementById("details");
const message = document.getElementById("message");

let companies = [];
let jobs = [];
let view = { x: 0, y: 0, zoom: 1 };    // which part of the map is visible

/* ---------- Talking to the server ---------- */

async function request(address, method = "GET", data) {
  const response = await fetch(address, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!response.ok) throw new Error(`${method} ${address}: ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function load() {
  [companies, jobs] = await Promise.all([request("/api/companies"), request("/api/jobs")]);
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

  if (companies.includes(entry)) {
    details.append(element("h2", "", entry.name), element("p", "", entry.note ?? ""));
  } else {
    details.append(
      element("h2", "", entry.title),
      element("p", "", `${entry.company}, ${entry.location ?? "location open"}`),
      element("p", "", `Start: ${entry.start_date ? formatDate(entry.start_date) : "open"}`),
      statusSelect(entry),
      undoRedoButtons(entry),
    );
    for (const doc of entry.documents) {
      const link = element("a", "", `Open ${KIND[doc.kind]}`);
      link.href = `/documents/${doc.id}`;
      link.target = "_blank";
      details.append(link);
    }
    const history = element("ul", "", "");
    for (const change of entry.history) history.append(element("li", "", `${formatDate(change.since)}: ${STATUS[change.status]}`));
    details.append(element("h3", "", "History"), history);
  }
  details.hidden = false;
}

/* ---------- Adding a job ---------- */

function field(label, input) {
  const wrapper = element("label", "field", label);
  wrapper.append(input);
  return wrapper;
}

function input(name, settings = {}) {
  return Object.assign(document.createElement("input"), { name, autocomplete: "off", ...settings });
}

function showJobForm() {
  closeDetails();
  const form = element("form", "", "");

  // The browser suggests the known companies while you type. Any other name is allowed too.
  const suggestions = document.createElement("datalist");
  suggestions.id = "companies";
  suggestions.append(...companies.map(c => new Option(c.name, c.name)));
  const company = input("company", { required: true });
  company.setAttribute("list", "companies");
  const hint = element("p", "hint", "");
  hint.setAttribute("role", "status");
  company.addEventListener("input", () => {
    const name = company.value.trim();
    const known = companies.some(c => c.name.toLowerCase() === name.toLowerCase());
    hint.textContent = name && !known ? `“${name}” is new and will be added to your companies.` : "";
  });

  const status = Object.assign(document.createElement("select"), { name: "status" });
  for (const [value, text] of Object.entries(STATUS)) status.add(new Option(text, value));
  const save = element("button", "save", "Save job");
  const cancel = element("button", "close", "Cancel");
  cancel.type = "button";    // otherwise it would submit the form
  cancel.addEventListener("click", closeDetails);

  form.append(
    cancel, element("h2", "", "Add job"),
    field("Company", company), suggestions, hint,
    field("Title", input("title", { required: true })),
    field("Location", input("location")),
    field("Start date", input("start_date", { type: "date" })),
    field("Status", status),
    save,
  );
  form.addEventListener("submit", async e => {
    e.preventDefault();    // stay on the page instead of loading a new one
    save.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    data.start_date ||= null;    // an empty date field means: still open
    let id;
    try {
      ({ id } = await request("/api/jobs", "POST", data));
    } catch {
      save.disabled = false;    // the form stays open, nothing you typed is lost
      message.textContent = "The job was not saved. Are company and title filled in, and is the server running?";
      return;
    }
    message.textContent = "";
    await load();
    showAll();
    showDetails(jobs.find(j => j.id === id));
  });
  details.replaceChildren(form);
  details.hidden = false;
  company.focus();
}

/* ---------- Start ---------- */

document.getElementById("add-job").addEventListener("click", showJobForm);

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
