const STATUS = {
  idea: "Idea", ready: "Ready to send", sent: "Sent", interview: "Interview",
  offer: "Offer", rejected: "Rejected", paused: "Paused",
};
const KIND = { cover_letter: "Cover letter", resume: "Resume", certificate: "Certificate" };

const map = document.getElementById("map");
const world = document.getElementById("world");
const details = document.getElementById("details");
const message = document.getElementById("message");
const trashButton = document.getElementById("open-trash");
const suggestionsButton = document.getElementById("open-suggestions");

let companies = [];
let cards = [];    // the tiles on the board. Each one belongs to a company, and a company can have several
let jobs = [];
let areas = [];    // fields you draw on the board, they lie behind the cards
let suggestions = [];
let trash = { jobs: [], documents: [], areas: [] };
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
  [companies, cards, jobs, trash, sharedDocuments, areas] = await Promise.all(
    ["/api/companies", "/api/cards", "/api/jobs", "/api/trash", "/api/shared-documents", "/api/areas"].map(address => request(address)),
  );
  trashButton.querySelector("span").textContent = trash.jobs.length + trash.documents.length + trash.areas.length || "";
  await loadSuggestions();
  build();
  place();
}

/** Without suggestions the button is hidden, so the app looks the same if you never use a language model. */
async function loadSuggestions() {
  suggestions = await request("/api/suggestions");
  suggestionsButton.hidden = !suggestions.length;
  suggestionsButton.querySelector("span").textContent = suggestions.length;
}

/* ---------- Arranging: the saved place, otherwise a calculated one ---------- */

const GRID = 24;    // distance between the dots, cards snap to them
const GAP = 2 * GRID;

/** Fills columns from the left: every card goes to the column that is the shortest so far. */
function arrange() {
  if (!cards.length) return;
  const width = cards[0].button.offsetWidth;
  const area = cards.reduce((sum, c) => sum + (width + GAP) * (c.button.offsetHeight + GAP), 0);
  const count = Math.max(1, Math.round(Math.sqrt(area * 1.6) / (width + GAP)));    // about as wide as a screen
  const heights = Array(Math.min(count, cards.length)).fill(0);
  // In the order they were added, so that a new card does not push the others around. The server sends them like that
  for (const card of cards) {
    const column = heights.indexOf(Math.min(...heights));
    const calculated = { x: column * (width + GAP), y: heights[column] };
    // Moved cards keep their column slot, otherwise all others would jump after every move
    heights[column] += Math.ceil((card.button.offsetHeight + GAP) / GRID) * GRID;
    card.place = card.x == null ? calculated : { x: card.x, y: card.y };
  }
}

/** The free place that is closest to this card: beside it, below it, then further away. */
function freePlaceNear(card, newCard) {
  const box = (place, node) => ({ ...place, right: place.x + node.offsetWidth, bottom: place.y + node.offsetHeight });
  const others = cards.filter(c => c !== newCard).map(c => box(c.place, c.button));
  const isFree = place => {
    const mine = box(place, newCard.button);
    return others.every(o => mine.x >= o.right || mine.right <= o.x || mine.y >= o.bottom || mine.bottom <= o.y);
  };
  const { x, y } = card.place;
  const wide = card.button.offsetWidth + GAP;
  const below = card.button.offsetHeight + GAP;
  const places = [];
  for (let step = 1; step <= 40; step++) places.push([step * wide, 0], [0, below + (step - 1) * 4 * GRID], [-step * wide, 0]);
  const place = places.map(([dx, dy]) => ({ x: snap(x + dx), y: snap(y + dy) })).find(isFree);
  return place ?? { x: snap(edges(0).right + GAP), y: snap(y) };
}

/* ---------- Drawing ---------- */

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;    // textContent instead of innerHTML: text stays text and never becomes code
  return node;
}

/** A symbol from icons.svg. */
function symbol(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.append(document.createElementNS("http://www.w3.org/2000/svg", "use"));
  svg.firstChild.setAttribute("href", `icons.svg#${name}`);
  return svg;
}

/** A button that only shows a symbol from icons.svg. The tooltip says what it does, also to screen readers. */
function iconButton(className, icon, tip, onClick) {
  const button = element("button", `icon-button ${className}`, "");
  button.type = "button";    // otherwise it would submit the form it is in
  button.dataset.tip = tip;
  button.setAttribute("aria-label", tip);
  button.append(symbol(icon));
  button.addEventListener("click", onClick);
  return button;
}

const cardName = card => card.label ? `${card.company}, ${card.label}` : card.company;

/** Creates the areas and the cards with their jobs. */
function build() {
  world.replaceChildren();
  areas.forEach(buildArea);    // first, so that they lie behind the cards
  for (const card of cards) {
    card.button = element("section", "card", "");
    const name = element("button", "name", card.company);
    if (card.label) name.append(element("span", "label", card.label));
    name.dataset.tip = "Drag to move, click to rename, right-click for more";
    name.addEventListener("click", () => showDetails(card));
    card.button.append(name);
    const own = jobs.filter(j => j.card_id === card.id);
    if (!own.length) card.button.append(element("p", "empty", "Drag jobs here"));
    for (const job of own) {
      job.button = element("button", `job ${job.status}`, "");
      job.button.append(element("b", "", job.title), element("span", "", shortStatus(job)));
      job.button.addEventListener("click", () => showDetails(job));
      makeDraggable(job.button, job.button, () => startCarryingJob(job));
      acceptFiles(job.button, files => showUpload(job, files));
      openMenuOn(job.button, () => jobMenu(job));
      card.button.append(job.button);
    }
    makeDraggable(card.button, card.button, () => startMovingCard(card));
    openMenuOn(card.button, () => cardMenu(card));
    world.append(card.button);
  }
}

/** Puts every area and every card in its place. */
function place() {
  arrange();
  for (const area of areas) {
    for (const side of ["width", "height"]) area.button.style[side] = `${area[side]}px`;
    area.button.style.left = `${area.x}px`;
    area.button.style.top = `${area.y}px`;
  }
  for (const { button, place } of cards) {
    button.style.left = `${place.x}px`;
    button.style.top = `${place.y}px`;
  }
}

/* ---------- Dragging ---------- */

const snap = value => Math.round(value / GRID) * GRID;

const savePlace = card => request(`/api/cards/${card.id}/position`, "PUT", { x: card.x, y: card.y });

function startMovingCard(card) {
  const { place: from, x, y } = card;
  return {
    move(dx, dy) { card.x = snap(from.x + dx); card.y = snap(from.y + dy); },
    moveExactly(dx, dy) { card.x = from.x + dx; card.y = from.y + dy; },
    undo() { card.x = x; card.y = y; },
    save: () => savePlace(card),
    trash: () => trashCard(card),
  };
}

/**
 * Lets you drag a node by its handle. start() runs when you press the mouse and returns what this drag does:
 * move(dx, dy) in board units, undo(), save() and, if it may end in the trash, trash(). Without save() everything
 * goes back to its place, and drop() decides what happens. A short click still opens what is under the mouse.
 */
function makeDraggable(handle, node, start) {
  let dragged = false;

  handle.addEventListener("pointerdown", down => {
    if (down.button !== 0 || down.ctrlKey) return;    // on a Mac, Ctrl and a click is a right-click
    down.stopPropagation();    // otherwise whatever lies behind would move as well
    const drag = start();
    dragged = false;

    // Listen on the whole window, because a fast mouse leaves the node. "end" switches all three off again
    const end = new AbortController();
    const listen = (type, react) => addEventListener(type, e => {
      if (e.pointerId === down.pointerId) react(e);
    }, { signal: end.signal });

    listen("pointermove", e => {
      const dx = e.clientX - down.clientX, dy = e.clientY - down.clientY;
      if (!dragged && Math.hypot(dx, dy) < 6) return;    // a small tremble is still a click
      dragged = true;
      node.classList.add("dragged");
      hideTip();
      drag.move(dx / view.zoom, dy / view.zoom, e);
      place();
      showTrashTarget(Boolean(drag.trash), e);
    });
    listen("pointercancel", () => {
      end.abort();
      node.classList.remove("dragged");
      showTrashTarget(false);
      drag.undo();
      place();
    });
    listen("pointerup", async e => {
      end.abort();
      node.classList.remove("dragged");
      showTrashTarget(false);
      if (!dragged) return;
      setTimeout(() => { dragged = false; });    // after the click that the browser reports now
      const intoTrash = drag.trash && isOver(trashButton, e);
      if (intoTrash || !drag.save) {
        drag.undo();    // first back to the old place, so that it is there again after a restore
        place();
        if (intoTrash) await drag.trash();
        else await drag.drop?.();
        return;
      }
      try {
        await drag.save();
        message.textContent = "";
      } catch {
        drag.undo();    // not saved, so do not pretend it was
        place();
        message.textContent = "The change on the board was not saved. Is the server still running?";
      }
    });
  });
  // After dragging, the browser also reports a click. We catch it before it opens anything.
  handle.addEventListener("click", e => { if (dragged) e.stopPropagation(); }, true);
}

function isOver(node, e) {
  const box = node.getBoundingClientRect();
  return e.clientX > box.left && e.clientX < box.right && e.clientY > box.top && e.clientY < box.bottom;
}

/** While you drag something, the trash can grows. It lights up when you are above it. */
function showTrashTarget(visible, e) {
  trashButton.classList.toggle("waiting", visible);
  trashButton.classList.toggle("over", visible && isOver(trashButton, e));
}

/** Jobs and documents stay where they are, a copy follows the mouse. */
function startCarrying(node, trash) {
  const box = node.getBoundingClientRect();
  let copy = null;
  return {
    move(dx, dy, e) {
      if (!copy) {
        copy = node.cloneNode(true);
        copy.classList.add("carried");
        copy.style.width = `${node.offsetWidth}px`;
        const host = details.contains(node) ? details : document.body;    // where its styles apply
        host.append(copy);
      }
      const scale = Math.min(box.width, 220) / node.offsetWidth;
      copy.style.transform = `translate(${e.clientX}px, ${e.clientY}px) scale(${scale}) translate(-50%, -50%)`;
    },
    undo() { copy?.remove(); },
    trash,
  };
}

/** A job can also be dropped onto another card. */
function startCarryingJob(job) {
  const carrying = startCarrying(job.button, () => trashJob(job));
  let target;
  return {
    ...carrying,
    move(dx, dy, e) {
      carrying.move(dx, dy, e);
      const above = document.elementFromPoint(e.clientX, e.clientY)?.closest(".card");    // what you see on top counts
      target?.button.classList.remove("drop");
      target = cards.find(c => c.button === above && c.id !== job.card_id);
      target?.button.classList.add("drop");
    },
    undo() {
      carrying.undo();
      target?.button.classList.remove("drop");
    },
    drop: async () => { if (target) await moveJob(job, target); },
  };
}

async function moveJob(job, card) {
  try {
    await request(`/api/jobs/${job.id}/card`, "PUT", { card_id: card.id });
  } catch {
    message.textContent = "The job was not moved. Is the server still running?";
    return;
  }
  closeDetails();
  await load();
  message.textContent = card.company_id === job.company_id
    ? `“${job.title}” is now on the card “${cardName(card)}”.` : `“${job.title}” now belongs to ${card.company}.`;
}

/* ---------- The menu of the right mouse button ---------- */

const menu = document.getElementById("menu");

/** entries are [symbol, tooltip, what a click does]. Without a symbol the text itself is shown, for example the name of a card. */
function showMenu(at, entries) {
  menu.replaceChildren(...entries.map(([icon, text, onClick]) => {
    const choose = () => { menu.hidden = true; hideTip(); onClick(at); };
    const button = icon ? iconButton("", icon, text, choose) : element("button", "", text);
    if (!icon) button.addEventListener("click", choose);
    button.setAttribute("role", "menuitem");
    return button;
  }));
  menu.classList.toggle("names", !entries[0][0]);
  menu.hidden = false;
  menu.style.left = `${Math.min(at.x, innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(at.y, innerHeight - menu.offsetHeight - 8)}px`;
  menu.firstChild.focus();
}

function openMenuOn(node, entries) {
  node.addEventListener("contextmenu", e => {
    e.preventDefault();
    e.stopPropagation();    // otherwise the menu of what lies behind would open too
    hideTip();
    // opened with the keyboard there is no pointer, then it opens at the element
    showMenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : node.getBoundingClientRect(), entries(e));
  });
}

menu.addEventListener("keydown", e => {
  const buttons = [...menu.children];
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  buttons.at((buttons.indexOf(document.activeElement) + step) % buttons.length).focus();
});
addEventListener("keydown", e => { if (e.key === "Escape") menu.hidden = true; });
for (const type of ["pointerdown", "wheel"]) {
  addEventListener(type, e => { if (!menu.contains(e.target)) menu.hidden = true; }, true);    // true: before the board reacts
}
addEventListener("blur", () => { menu.hidden = true; });    // you switched to another window

const cardMenu = card => [
  ["copy", "Duplicate card, without jobs", () => duplicateCard(card)],
  ["pencil", "Edit name and label", () => showDetails(card)],
  ["trash3", "Move to trash", () => trashCard(card)],
];

const otherCards = job => cards.filter(c => c.company_id === job.company_id && c.id !== job.card_id);

const jobMenu = job => [
  ...otherCards(job).length ? [["arrow-left-right", "Move to another card", at =>
    showMenu(at, otherCards(job).map(card => ["", cardName(card), () => moveJob(job, card)]))]] : [],
  ["window-plus", "Move to a new card", async () => {
    const card = await duplicateCard(cards.find(c => c.id === job.card_id));
    if (!card) return;
    await moveJob(job, card);
    editLabel(card.id);
  }],
  ["pencil", "Edit job", () => showJobForm(job)],
  ["trash3", "Move to trash", () => trashJob(job)],
];

openMenuOn(map, e => {
  const place = { x: snap((e.clientX - view.x) / view.zoom), y: snap((e.clientY - view.y) / view.zoom) };
  return [
    ["window-plus", "New card", () => showNewCard(place)],
    ["file-earmark-plus", "Add job", () => showJobForm()],
    ["plus-square-dotted", "Add area", addArea],
  ];
});

/* ---------- Cards ---------- */

/** Another card for the same company, right beside it. Jobs exist only once, so it starts empty. */
async function duplicateCard(card) {
  try {
    const { id } = await request("/api/cards", "POST", { company: card.company });
    await load();
    const added = cards.find(c => c.id === id);
    Object.assign(added, freePlaceNear(cards.find(c => c.id === card.id), added));
    await savePlace(added);
    place();
    editLabel(id);
    message.textContent = "";
    return added;
  } catch {
    message.textContent = "The card was not added. Is the server still running?";
  }
}

function editLabel(cardId) {
  showDetails(cards.find(c => c.id === cardId));
  details.querySelector("[name=label]").focus();
}

/** A card for any company, at the place you clicked. */
function showNewCard(place) {
  closeDetails();
  const form = element("form", "", "");
  form.append(
    iconButton("close", "x-lg", "Cancel", closeDetails),
    element("h2", "", "New card"),
    ...companyFields(), labelField(), element("button", "save", "Add card"),
  );
  form.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const { id } = await request("/api/cards", "POST", { company: form.elements.company.value, label: form.elements.label.value });
      await savePlace({ id, ...place });
      closeDetails();
      await load();
      message.textContent = "";
    } catch {
      message.textContent = "The card was not added. Is the server still running?";
    }
  });
  details.replaceChildren(form);
  details.hidden = false;
  form.elements.company.focus();
}

function labelField(label = "") {
  const input = Object.assign(document.createElement("input"), { name: "label", autocomplete: "off", value: label, placeholder: "Rejected, Hamburg …" });
  return field("Label (optional)", input);
}

async function trashCard(card) {
  const isEmpty = !jobs.some(job => job.card_id === card.id);
  const moved = await moveToTrash(`/api/cards/${card.id}`, `All jobs on the card “${cardName(card)}” are`);
  if (moved && isEmpty) message.textContent = `The empty card “${cardName(card)}” is deleted.`;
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

/** The rectangle around everything on the board. */
function edges(margin) {
  const boxes = [
    ...areas.map(a => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
    ...cards.map(c => ({ ...c.place, width: c.button.offsetWidth, height: c.button.offsetHeight })),
  ];
  return {
    left: Math.min(...boxes.map(b => b.x)) - margin,
    top: Math.min(...boxes.map(b => b.y)) - margin,
    right: Math.max(...boxes.map(b => b.x + b.width)) + margin,
    bottom: Math.max(...boxes.map(b => b.y + b.height)) + margin,
  };
}

function showAll() {
  if (!cards.length && !areas.length) return;
  const { left, top, right, bottom } = edges(GAP);
  const header = 76;    // room for the title
  const width = innerWidth - (details.hidden ? 0 : details.offsetWidth % innerWidth);    // only the part the details leave free
  const zoom = Math.min(1.2, width / (right - left), (innerHeight - header) / (bottom - top));
  view = {
    x: width / 2 - (left + right) / 2 * zoom,
    y: header + (innerHeight - header) / 2 - (top + bottom) / 2 * zoom,
    zoom,
  };
  applyView();
}

map.addEventListener("pointerdown", e => { if (e.button === 0 && !e.ctrlKey) map.setPointerCapture(e.pointerId); });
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
  world.querySelectorAll(".selected").forEach(node => node.classList.remove("selected"));
}

function showDetails(entry) {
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

/** Changes the name of the company and the label of this card. The name of another company puts both together. */
function cardForm(card) {
  const form = element("form", "", "");
  const save = element("button", "save", "Save");
  const twin = name => companies.find(c => c.id !== card.company_id && c.name.toLowerCase() === name.toLowerCase());
  form.append(
    ...companyFields(card.company, name => twin(name) ? `“${twin(name).name}” is already on your board. Both become one company, cards with a label stay separate.` : ""),
    labelField(card.label ?? ""),
    save,
    element("p", "help", "The name counts for all cards of this company, the label only for this one. Move jobs by dragging them from card to card."),
  );
  const another = element("button", "second", "Duplicate card, without jobs");
  another.type = "button";
  another.addEventListener("click", () => duplicateCard(card));
  form.append(another);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    save.disabled = true;
    const { company, label } = form.elements;
    try {
      await request(`/api/cards/${card.id}/label`, "PUT", { label: label.value });
      if (company.value.trim() !== card.company) await request(`/api/companies/${card.company_id}/name`, "PUT", { name: company.value });
    } catch {
      save.disabled = false;
      message.textContent = "The card was not saved. Is the server still running?";
      return;
    }
    message.textContent = "";
    await load();
    const saved = cards.find(c => c.id === card.id);    // gone, if its jobs moved to the card of the other company
    if (saved) showDetails(saved);
    else closeDetails();
  });
  return form;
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

const newCompanyHint = name => companies.some(c => c.name.toLowerCase() === name.toLowerCase())
  ? "" : `“${name}” is new and will be added to your companies.`;

/** The company field. The browser suggests known companies while you type, any other name is allowed too. */
function companyFields(name = "", explain = newCompanyHint) {
  const known = document.createElement("datalist");
  known.id = "companies";
  known.append(...companies.map(c => new Option(c.name, c.name)));
  const input = Object.assign(document.createElement("input"), { name: "company", autocomplete: "off", required: true });
  input.setAttribute("list", "companies");
  const hint = element("p", "hint", "");
  hint.setAttribute("role", "status");
  input.addEventListener("input", () => {
    const typed = input.value.trim();
    hint.textContent = typed && explain(typed);
  });
  input.value = name;
  input.dispatchEvent(new Event("input"));    // shows the hint for a name that is already filled in
  return [field("Company", input), known, hint];
}

function statusField() {
  const select = Object.assign(document.createElement("select"), { name: "status" });
  for (const [value, text] of Object.entries(STATUS)) select.add(new Option(text, value));
  return field("Status", select);
}

/** Without a job the form adds a new one, with a job it edits that one. A suggestion fills in a new one. */
function showJobForm(job, suggestion) {
  closeDetails();
  const form = element("form", "", "");
  const save = element("button", "save", "Save job");
  const cancel = iconButton("close", "x-lg", "Cancel", () => {
    if (suggestion) showSuggestions();
    else if (job) showDetails(job);
    else closeDetails();
  });

  form.append(cancel, element("h2", "", job ? "Edit job" : suggestion ? "Check suggestion" : "Add job"));
  if (suggestion) form.append(element("p", "", "A language model filled this in and can be wrong. Compare it with the posting."));
  form.append(...companyFields(job?.company ?? suggestion?.company));
  if (!job) form.append(statusField());
  form.append(...FACTS.map(fact => factField(fact, job ?? suggestion)), save);

  form.addEventListener("submit", async e => {
    e.preventDefault();    // stay on the page instead of loading a new one
    save.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    if (suggestion) data.suggestion = suggestion.id;    // the server removes it together with saving the job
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
    showDetails(jobs.find(j => j.id === id));
    if (!job) showAll();
  });
  details.replaceChildren(form);
  details.hidden = false;
  details.scrollTop = 0;
  form.querySelector("input").focus();
}

/* ---------- Suggestions ---------- */

function showSuggestions() {
  closeDetails();
  details.replaceChildren(
    iconButton("close", "x-lg", "Close", closeDetails),
    element("h2", "", "Suggested jobs"),
    element("p", "", "Nothing here is on your board yet."),
    ...suggestions.map(suggestion => {
      const row = element("div", "trashed", "");
      const check = element("button", "", "Check");
      const dismiss = element("button", "danger", "Dismiss");
      dismiss.dataset.tip = "Deletes the suggestion for good";
      check.addEventListener("click", () => showJobForm(null, suggestion));
      dismiss.addEventListener("click", async () => {
        try {
          await request(`/api/suggestions/${suggestion.id}`, "DELETE");
          await loadSuggestions();
        } catch {
          message.textContent = "The suggestion was not dismissed. Is the server still running?";
          return;
        }
        message.textContent = "";
        if (suggestions.length) showSuggestions();
        else closeDetails();
      });
      const origin = `${suggestion.company}, suggested ${formatDate(suggestion.created_on)}`;
      row.append(element("b", "", suggestion.title), element("p", "", origin), check, dismiss);
      return row;
    }),
  );
  details.hidden = false;
  details.scrollTop = 0;
}

/* ---------- Adding documents ---------- */

const fileName = doc => doc.path.split("/").pop();

const addedOn = doc => doc.added_on ? `Added ${formatDate(doc.added_on)}` : "Date unknown";

function fileLink(doc, address, text) {
  const link = element("a", "", text);
  link.href = `${address}/${doc.id}`;
  link.target = "_blank";
  return link;
}

/** A shared document in a list. The name is easier to read without "_" and ".pdf", the tooltip has the real one. */
function sharedRow(doc) {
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

function sectionTitle(icon, text) {
  const title = element("h3", "", text);
  title.prepend(symbol(icon));
  return title;
}

/** Adds a checkbox to the row. save(checked) sends the change to the server. */
function addCheckbox(row, text, tip, checked, save) {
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
function newestBadge() {
  const badge = element("b", "newest", "Newest");
  badge.prepend(symbol("star-fill"));
  return badge;
}

/** A document with its first page. The newest version is large, older ones are small below it. */
function documentCard(job, doc, index, count) {
  const row = element("div", "document page", "");
  row.classList.toggle("older", index > 0);
  const link = fileLink(doc, "/documents", "");
  link.dataset.tip = "Open the PDF";
  const picture = Object.assign(document.createElement("img"), { src: `/documents/${doc.id}/preview`, alt: "" });
  picture.addEventListener("error", () => picture.replaceWith(element("i", "", "No preview")));
  link.append(picture, fileName(doc));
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
function includedRow(job, doc) {
  const ticked = job.shared_documents.includes(doc.id);
  return addCheckbox(sharedRow(doc), "Included", "This company received the document", ticked, async included => {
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

/** Asks the server what a PDF is. kind is null if it does not know, for example with a scan. You always have the last word.
    With the name of its folder, a cover letter also tells the company and the job. */
async function recognize(file, folder) {
  const query = new URLSearchParams({ name: file.name, ...(folder && { folder }) });
  try {
    const found = await request(`/api/recognize?${query}`, "POST", file);
    return { ...found, kind: found.kind === "unknown" ? null : found.kind };
  } catch {
    return { kind: null, letter: null, folder_names: null };    // too large or not a real PDF. Saving it will say so
  }
}

/** Takes over what you changed in Finder. Only on request, so nothing disappears from the board on its own. */
async function refreshFromFolder() {
  message.textContent = "Comparing with the folder …";
  try {
    const { added, renamed, removed, unclear, missing } = await request("/api/refresh", "POST", {});
    closeDetails();
    await load();
    const parts = [];
    if (added.length) parts.push(`${added.length} added`);
    if (renamed.length) parts.push(`${renamed.length} renamed`);
    if (removed.length) parts.push(`${removed.length} removed, because the file is gone`);
    if (missing.length) parts.push(`${missing.length} shared ${missing.length === 1 ? "document is" : "documents are"} missing in the folder but ticked for a job (${missing.map(path => path.split("/").pop()).join(", ")})`);
    if (unclear.length) parts.push(`${unclear.length} not recognized, please drop ${unclear.length === 1 ? "it" : "them"} onto the job (${unclear.map(path => path.split("/").pop()).join(", ")})`);
    message.textContent = parts.length ? `Refreshed: ${parts.join("; ")}.` : "The board matches the folder.";
  } catch (error) {
    message.textContent = error.message.endsWith("409")
      ? "All files are gone at once, so nothing was changed. Is the folder still in its place?"
      : "The board was not refreshed. Is the server still running?";
  }
}

async function showFolderName() {
  const { name, path } = await request("/api/folder");
  const label = document.getElementById("folder-name");
  label.textContent = name;
  label.title = path;
  document.title = `${name} – Applicanvas`;
}

function onlyPdfs(files) {
  const pdfs = files.filter(f => f.name.toLowerCase().endsWith(".pdf"));
  message.textContent = pdfs.length < files.length ? "Only PDF files are possible, the others were left out." : "";
  return pdfs;
}

/** Asks what each file is, then sends them one after the other. */
async function showUpload(job, files) {
  const pdfs = onlyPdfs(files);
  if (!pdfs.length) return;
  const found = await Promise.all(pdfs.map(file => recognize(file)));

  closeDetails();
  job.button.classList.add("selected");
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
    showDetails(jobs.find(j => j.id === job.id));
  });
  details.replaceChildren(form);
  details.hidden = false;
  details.scrollTop = 0;
  save.focus();
}

/* ---------- Uploading to a job portal ---------- */

/** Asks which PDFs the portal wants. The server copies them into the upload folder and opens it. */
function showUploadChoice(job) {
  closeDetails();
  job.button.classList.add("selected");
  const form = element("form", "", "");
  const save = element("button", "save", "Open upload folder");
  const sent = element("button", "second", "Mark as sent");
  sent.type = "button";
  sent.dataset.tip = "After the upload: ticks these documents and sets the status to Sent, with today's date";
  const newest = Object.keys(KIND).map(kind => job.documents.find(doc => doc.kind === kind));    // the newest come first
  const choice = (icon, title, documents, name, isChosen) => documents.length ? [
    sectionTitle(icon, title),
    ...documents.map(doc => {
      const label = element("label", "choice", "");
      const box = Object.assign(document.createElement("input"), { type: "checkbox", name, value: doc.id, checked: isChosen(doc) });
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
    element("p", "", "The chosen PDFs replace the ones in your upload folder. The originals stay where they are."),
    ...choice("file-earmark-text", "Documents", job.documents, "documents", doc => newest.includes(doc)),
    ...choice("folder2-open", "Shared documents", sharedDocuments, "shared_documents", doc => job.shared_documents.includes(doc.id)),
    save, sent,
  );
  const update = () => { save.disabled = sent.disabled = !form.querySelector(":checked"); };
  const chosen = () => {
    const ids = name => new FormData(form).getAll(name).map(Number);
    return { documents: ids("documents"), shared_documents: ids("shared_documents") };
  };
  form.addEventListener("change", update);
  update();

  form.addEventListener("submit", async e => {
    e.preventDefault();
    save.disabled = true;
    const data = chosen();
    try {
      const { folder, opened } = await request(`/api/jobs/${job.id}/upload-folder`, "POST", data);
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
    const updated = jobs.find(j => j.id === job.id);
    showDetails(updated);
    message.textContent = `The documents are ticked. Status: ${STATUS[updated.status]} since ${formatDate(updated.since)}.`;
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
  const close = iconButton("close", "x-lg", "Close", closeDetails);
  const title = element("h2", "", "Shared documents");
  title.dataset.tip = "For every job: grades, enrollment and other proofs. Files you put into the folder yourself appear after Refresh.";
  details.replaceChildren(
    close,
    title,
    ...sharedDocuments.map(doc => {
      const count = jobs.filter(job => job.shared_documents.includes(doc.id)).length;
      const row = sharedRow(doc);
      row.append(element("em", "", `${count} ${count === 1 ? "job" : "jobs"}`));
      row.append(iconButton("", "pencil", "Rename", () => showRename(row, doc)));
      return row;
    }),
    uploadArea(uploadShared),
  );
  details.hidden = false;
  details.scrollTop = 0;
}

/** Renames the file itself, so the next upload uses the new name too. */
function showRename(row, doc) {
  const form = element("form", "document", "");
  const input = Object.assign(document.createElement("input"), { name: "name", value: fileName(doc).replace(/\.pdf$/i, ""), required: true, autocomplete: "off" });
  form.append(field("New name", input), element("button", "save", "Save name"), element("p", "help", "Umlauts and accents are spelled out, because some job portals reject them."));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await request(`/api/shared-documents/${doc.id}/name`, "PUT", { name: input.value });
      await load();
      message.textContent = "";
      showSharedDocuments();
    } catch {
      message.textContent = "The document was not renamed. Is the file still there, and is the server still running?";
    }
  });
  row.replaceWith(form);
  input.select();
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

/* ---------- Areas ---------- */

const COLORS = ["blue", "yellow", "green", "purple", "pink", "gray"];

const areaFacts = ({ title, color, x, y, width, height }) => ({ title, color, x, y, width, height });

function buildArea(area) {
  area.button = element("section", `area ${area.color}`, "");
  const title = element("button", "", area.title);
  title.dataset.tip = "Drag to move, click to edit";
  const corner = element("div", "corner", "");
  corner.dataset.tip = "Drag to resize";
  area.button.append(title, corner);
  area.button.addEventListener("click", () => showArea(area));
  makeDraggable(area.button, area.button, () => startMovingArea(area));
  makeDraggable(corner, area.button, () => startResizing(area));
  world.append(area.button);
}

/** A card lies on an area if its center does. */
function liesOn(area, card) {
  const x = card.place.x + card.button.offsetWidth / 2;
  const y = card.place.y + card.button.offsetHeight / 2;
  return x > area.x && x < area.x + area.width && y > area.y && y < area.y + area.height;
}

function startMovingArea(area) {
  const { x, y } = area;
  const passengers = cards.filter(c => liesOn(area, c)).map(card => ({ card, ...startMovingCard(card) }));
  return {
    move(dx, dy) {
      area.x = snap(x + dx);
      area.y = snap(y + dy);
      // Everything moves by the same distance, so the arrangement inside stays as it was
      passengers.forEach(p => p.moveExactly(area.x - x, area.y - y));
    },
    undo() {
      Object.assign(area, { x, y });
      passengers.forEach(p => p.undo());
    },
    save: () => request(`/api/areas/${area.id}`, "PUT", {
      ...areaFacts(area),
      cards: passengers.map(({ card: { id, x, y } }) => ({ id, x, y })),
    }),
    trash: () => trashArea(area),
  };
}

function startResizing(area) {
  const { width, height } = area;
  return {
    move(dx, dy) {
      area.width = Math.max(10 * GRID, snap(width + dx));
      area.height = Math.max(6 * GRID, snap(height + dy));
    },
    undo: () => Object.assign(area, { width, height }),
    save: () => request(`/api/areas/${area.id}`, "PUT", areaFacts(area)),
  };
}

/** A new area goes to the free space on the right, so it never covers anything. */
async function addArea() {
  const board = cards.length || areas.length ? edges(0) : { right: 0, top: 0 };
  const area = {
    title: "New area", color: COLORS[areas.length % COLORS.length],
    x: snap(board.right + GAP), y: snap(board.top), width: 31 * GRID, height: 24 * GRID,
  };
  try {
    const { id } = await request("/api/areas", "POST", area);
    await load();
    showArea(areas.find(a => a.id === id));
    showAll();
    details.querySelector("input").select();
    message.textContent = "";
  } catch {
    message.textContent = "The area was not added. Is the server still running?";
  }
}

function showArea(area) {
  closeDetails();
  area.button.classList.add("selected");
  const close = iconButton("close", "x-lg", "Close", closeDetails);

  const change = async facts => {
    try {
      await request(`/api/areas/${area.id}`, "PUT", { ...areaFacts(area), ...facts });
      Object.assign(area, facts);
      message.textContent = "";
    } catch {
      message.textContent = "The change was not saved. Is the server still running?";
    }
    // Show what is really saved
    area.button.className = `area ${area.color} selected`;
    area.button.querySelector("button").textContent = area.title;
    title.value = area.title;
    colors.querySelectorAll("input").forEach(i => { i.checked = i.value === area.color; });
  };

  const title = Object.assign(document.createElement("input"), { value: area.title, autocomplete: "off" });
  title.addEventListener("change", () => title.value.trim() ? change({ title: title.value.trim() }) : title.value = area.title);
  title.addEventListener("keydown", e => { if (e.key === "Enter") title.blur(); });

  const colors = element("fieldset", "colors", "");
  colors.append(element("legend", "", "Color"), ...COLORS.map(color => {
    const input = Object.assign(document.createElement("input"), { type: "radio", name: "color", value: color, checked: color === area.color });
    input.className = color;
    input.setAttribute("aria-label", color);
    input.addEventListener("change", () => change({ color }));
    return input;
  }));

  details.replaceChildren(
    close, iconButton("", "trash3", "Move to trash", () => trashArea(area)),
    element("h2", "", "Area"), field("Title", title), colors,
    element("p", "", "Drag cards onto the area. When you move it, they move along. Drag its lower right corner to resize it."),
  );
  details.hidden = false;
  details.scrollTop = 0;
}

/* ---------- Trash ---------- */

/** Asks no question first, because everything can be restored. Returns whether it worked. */
async function moveToTrash(address, what) {
  try {
    await request(address, "DELETE");
    closeDetails();
    await load();
    message.textContent = `${what} in the trash. You can restore everything there.`;
    return true;
  } catch {
    message.textContent = "Nothing was moved to the trash. Is the server still running?";
    return false;
  }
}

const trashJob = job => moveToTrash(`/api/jobs/${job.id}`, `“${job.title}” is`);
const trashArea = area => moveToTrash(`/api/areas/${area.id}`, `The area “${area.title}” is`);

async function trashDocument(job, doc) {
  if (await moveToTrash(`/api/documents/${doc.id}`, `“${fileName(doc)}” is`)) showDetails(jobs.find(j => j.id === job.id));
}

function showTrash() {
  closeDetails();
  const close = iconButton("close", "x-lg", "Close", closeDetails);
  details.replaceChildren(close, element("h2", "", "Trash"));
  if (!trash.jobs.length && !trash.documents.length && !trash.areas.length) details.append(element("p", "", "The trash is empty."));
  if (trash.jobs.length) {
    details.append(element("h3", "", "Jobs"), ...trash.jobs.map(job =>
      trashRow(job.title, job.company, job.days_left, `/api/trash/jobs/${job.id}`)));
  }
  if (trash.documents.length) {
    details.append(element("h3", "", "Documents"), ...trash.documents.map(doc =>
      trashRow(fileName(doc), `${doc.company}: ${doc.job}`, doc.days_left, `/api/trash/documents/${doc.id}`)));
  }
  if (trash.areas.length) {
    details.append(element("h3", "", "Areas"), ...trash.areas.map(area =>
      trashRow(area.title, "Area", area.days_left, `/api/trash/areas/${area.id}`)));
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

/* ---------- Tooltips ---------- */

// Everything with a data-tip gets a tooltip, after a short moment or right away when you get there with the keyboard
const tip = document.getElementById("tip");
let tipTimer;

function hideTip() {
  clearTimeout(tipTimer);
  tip.hidden = true;
}

function showTip(node) {
  if (!node.isConnected) return;
  const box = node.getBoundingClientRect();
  tip.textContent = node.dataset.tip;
  tip.hidden = false;
  const below = box.bottom + 8 + tip.offsetHeight < innerHeight;
  const left = Math.min(box.left + box.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8);
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${below ? box.bottom + 8 : box.top - 8 - tip.offsetHeight}px`;
}

addEventListener("pointerover", e => {
  hideTip();
  const node = e.target.closest?.("[data-tip]");
  if (node && e.buttons === 0 && e.pointerType === "mouse") tipTimer = setTimeout(() => showTip(node), 450);
});
addEventListener("focusin", e => {
  hideTip();
  if (e.target.matches("[data-tip]:focus-visible")) showTip(e.target);
});
for (const type of ["pointerdown", "wheel", "focusout", "blur"]) addEventListener(type, hideTip, { capture: true, passive: true });

/* ---------- Light and dark ---------- */

const themeButton = document.getElementById("theme");

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;    // style.css has one block of colors for each value
  const other = theme === "dark" ? ["sun", "Light mode"] : ["moon-stars", "Dark mode"];    // shows what a click does
  themeButton.querySelector("use").setAttribute("href", `icons.svg#${other[0]}`);
  themeButton.dataset.tip = other[1];
  themeButton.setAttribute("aria-label", other[1]);
}

themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(theme);
  hideTip();
  localStorage.setItem("theme", theme);    // stays in this browser, it is a matter of taste and not application data
});
// Until you choose, follow the setting of the computer
setTheme(localStorage.getItem("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

/* ---------- Start ---------- */

document.getElementById("add-area").addEventListener("click", addArea);
document.getElementById("refresh").addEventListener("click", refreshFromFolder);
document.getElementById("open-shared").addEventListener("click", showSharedDocuments);
trashButton.addEventListener("click", showTrash);
suggestionsButton.addEventListener("click", showSuggestions);
// You come back from the chat where a job was just suggested
addEventListener("focus", () => loadSuggestions().catch(() => {}));

document.getElementById("add-job").addEventListener("click", () => showJobForm());

document.getElementById("show-all").addEventListener("click", showAll);
document.getElementById("rearrange").addEventListener("click", async () => {
  if (!confirm("Forget where you put the cards and rearrange them? Your areas stay.")) return;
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

// The height of a card depends on the font, so arrange once more when it has arrived
load().then(() => document.fonts.ready).then(() => {
  place();
  showAll();
  if (!cards.length && !suggestions.length && !trash.jobs.length) showWelcome();    // an area alone is not a start yet
}).catch(() => { message.textContent = "The data could not be loaded."; });
showFolderName().catch(() => {});
