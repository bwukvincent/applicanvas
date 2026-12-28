/* The first steps on an empty board: welcome, choose a folder, check what was found.
   The PDFs are only read. Copies go through the same addresses that map.js uses for adding a job and a document. */

const welcome = document.getElementById("welcome");

/** Shows one step: the text on the left, what belongs to it on the right. */
function showStep(title, left, right) {
  const heading = element("h2", "", title);
  heading.tabIndex = -1;    // lets the focus jump here, so that screen readers read the new step
  const text = element("section", "step", "");
  text.append(element("p", "brand", "Applicanvas"), heading, ...left);
  const stage = element("section", "stage", "");
  stage.append(...right);
  welcome.replaceChildren(text, stage);
  welcome.hidden = false;
  welcome.scrollTop = 0;
  message.textContent = "";
  heading.focus();
}

function actionButton(className, text, onClick) {
  const button = element("button", className, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function closeWelcome() {
  welcome.hidden = true;
  welcome.replaceChildren();
}

/* ---------- Step 1: what this is ---------- */

const EXAMPLES = [
  ["Northlight Robotics", "AI Assistants Internship", "ready", "Ready to send"],
  ["Heron Energy", "Automation Internship", "sent", "Sent 5 days ago"],
  ["Boulder Software", "Product Internship", "interview", "Interview"],
  ["Seagull Medtech", "AI Imaging Internship", "idea", "Idea"],
];

function showWelcome() {
  const cards = EXAMPLES.map(([company, title, status, text]) => {
    const card = element("div", "card", "");
    const job = element("div", `job ${status}`, "");
    job.append(element("b", "", title), element("span", "", text));
    card.append(element("div", "name", company), job);
    return card;
  });
  const examples = element("div", "examples", "");
  examples.append(...cards);
  showStep("All your applications on one board", [
    element("p", "", "See which cover letter is the newest, which one you sent and who still has to answer."),
    actionButton("main", "Set up my board", () => showFolderStep()),
  ], [element("p", "", "This is what it can look like:"), examples]);
}

/* ---------- Step 2: choosing the folder ---------- */

function showFolderStep(problem = "") {
  const promise = element("p", "promise", "");
  promise.append(
    element("b", "", "Your files stay as they are. "),
    "Applicanvas works with copies, so later changes in this folder do not show on the board. Nothing leaves this computer.",
  );
  const area = element("label", "folder", "");
  const input = Object.assign(document.createElement("input"), { type: "file", webkitdirectory: true });
  const status = element("p", "problem", problem);
  status.setAttribute("role", "status");
  area.append(
    element("strong", "", "Drop your folder or your PDFs here"), element("span", "", "or"),
    element("span", "main", "Choose a folder"), input, status,
  );

  const use = async (read, name) => {
    status.textContent = "Reading the folder …";
    let files;
    try {
      files = pdfsIn(await read());
    } catch {
      showFolderStep("The folder could not be read. Please try again.");
      return;
    }
    if (!files.length) {
      showFolderStep(`There are no PDFs in “${name}”. Please choose something else.`);
      return;
    }
    for (const [i, entry] of files.entries()) {    // one after the other, so that a large folder does not fill the memory
      status.textContent = `Reading PDF ${i + 1} of ${files.length} …`;
      Object.assign(entry, await recognize(entry.file, entry.folder || name));
    }
    let sorted;
    try {
      sorted = await request("/api/sort", "POST", files.map(({ file, folder, kind, letter, folder_names }) =>
        ({ name: file.name, folder, kind: kind ?? "unknown", letter, folder_names })));
    } catch {
      showFolderStep("The PDFs could not be sorted. Is the server still running?");
      return;
    }
    if (status.isConnected) showCheckStep(files, sorted);    // otherwise you chose the empty board in the meantime
  };
  input.addEventListener("change", () => {
    const files = [...input.files].map(file => ({ file, path: file.webkitRelativePath }));
    if (files.length) use(async () => files, files[0].path.split("/")[0]);
    else status.textContent = "This folder is empty. Please choose another one.";
  });
  const single = Object.assign(document.createElement("input"), { type: "file", multiple: true, accept: ".pdf" });
  const pick = element("label", "quiet pick", "Choose single PDFs instead");
  pick.append(single);
  single.addEventListener("change", () => {
    const files = [...single.files].map(file => ({ file, path: `PDFs/${file.name}` }));
    if (files.length) use(async () => files, "your selection");
  });
  area.addEventListener("dragover", () => area.classList.add("drop"));
  area.addEventListener("dragleave", () => area.classList.remove("drop"));
  area.addEventListener("drop", e => {
    area.classList.remove("drop");
    const entries = [...e.dataTransfer.items].map(item => item.webkitGetAsEntry()).filter(Boolean);    // gone after the first await
    if (entries.length === 1 && entries[0].isDirectory) use(() => filesIn(entries[0]), entries[0].name);
    else if (entries.length) use(async () => {
      const files = (await Promise.all(entries.map(filesIn))).flat();
      return files.map(({ file, path }) => ({ file, path: `PDFs/${path}` }));
    }, "your selection");
  });

  showStep("Where are your applications?", [
    element("p", "", "Choose the folder with your cover letters and resumes. It does not have to be tidy: I read which company and job a cover letter is for, and sort the rest by the file names."),
    promise,
    element("p", "small", "Your browser may ask whether you want to upload the files. They only go to this app on your own computer."),
    actionButton("quiet", "Start with an empty board", closeWelcome),
  ], [area, pick]);
}

/** All files in a dropped folder and its subfolders, each with its path, like the file dialog delivers them. */
async function filesIn(entry) {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    return [{ file, path: entry.fullPath.slice(1) }];
  }
  const reader = entry.createReader();
  const files = [];
  while (true) {    // the browser hands over a large folder in portions, an empty one is the end
    const portion = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!portion.length) return files;
    for (const child of portion) files.push(...await filesIn(child));
  }
}

/** The PDFs, each with its first subfolder: "Applications/Heron Energy/2026/CV.pdf" lies in "Heron Energy", a loose one in "". */
function pdfsIn(files) {
  const pdfs = [];
  for (const { file, path } of files) {
    if (!/\.pdf$/i.test(file.name) || file.name.startsWith(".")) continue;
    const parts = path.normalize().split("/");    // normalize: macOS stores ü as two characters
    pdfs.push({ file, folder: parts.length > 2 ? parts[1] : "" });
  }
  // Oldest first, because the board shows the document that was added last as the newest version
  return pdfs.sort((a, b) => a.file.lastModified - b.file.lastModified);
}

/* ---------- Step 3: checking what was found ---------- */

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** sorted comes from /api/sort: the jobs with their files, and the files that belong to no job for sure. */
function showCheckStep(files, sorted) {
  const form = element("form", "found", "");
  form.id = "found";
  const boxes = [];
  const rows = [];
  const pile = unsortedPile();
  form.append(pile.element);

  const addRow = (company, job) => {
    let box = company && boxes.find(box => sameName(box.company.value, company));
    if (!box) {
      box = companyBox(company);
      boxes.push(box);
      form.append(box.element);
    }
    const row = jobRow(job);
    rows.push(row);
    box.add(row);
    takesFiles(row);
    return row;
  };
  // A file moves by its menu or by dragging it. Both end here
  const move = (line, place) => {
    if (line.place === place) return;
    line.place.remove(line);
    place.add(line);
    line.sure = true;    // now it was you who decided
    line.show();
    update();
  };
  const takesFiles = place => {
    place.element.addEventListener("dragover", e => {
      if (!dragged || place.jobId) return;
      e.preventDefault();
      place.element.classList.add("drop");
    });
    place.element.addEventListener("dragleave", () => place.element.classList.remove("drop"));
    place.element.addEventListener("drop", () => {
      place.element.classList.remove("drop");
      if (dragged && !place.jobId) move(dragged, place);
    });
  };
  takesFiles(pile);
  let dragged = null;
  const lines = files.map(({ file, kind }) => {
    const line = fileLine(file, kind);
    line.element.addEventListener("dragstart", e => {
      dragged = line;
      e.dataTransfer.setData("text/plain", file.name);    // Firefox does not start without data
      pile.element.hidden = false;
    });
    line.element.addEventListener("dragend", () => { dragged = null; update(); });
    line.kind.addEventListener("change", () => {
      if (line.kind.value !== "move") return;
      line.kind.value = kind ?? "";
      move(line, pile);
      line.job.focus();
    });
    line.job.addEventListener("change", () => {
      const choice = line.job.value;
      if (choice === "new") {
        const row = addRow("", "");
        move(line, row);
        row.box.company.focus();
      } else if (choice.startsWith("job")) {
        move(line, rows[Number(choice.slice(3))]);
        line.kind.focus();
      }
    });
    return line;
  });

  const byName = (a, b) => a.company.localeCompare(b.company) || a.job.localeCompare(b.job);
  for (const found of sorted.jobs.sort(byName)) {
    const row = addRow(found.company, found.job);
    for (const { file, sure } of found.files) {
      lines[file].sure = sure;
      row.add(lines[file]);
    }
  }
  for (const index of sorted.unsorted) {
    pile.add(lines[index]);
    if (files[index].kind === "certificate") lines[index].general = true;    // grades usually go to every company
  }

  const save = element("button", "main", "");
  save.setAttribute("form", form.id);    // the button is on the left, the form on the right
  const back = actionButton("quiet", "Choose something else", () => showFolderStep());
  const open = element("p", "", "");
  open.setAttribute("role", "status");
  const status = element("p", "problem", "");
  status.setAttribute("role", "status");
  const chosen = () => rows.filter(row => row.tick.checked);
  function update() {
    const number = chosen().length;
    save.textContent = `Put ${number} ${number === 1 ? "job" : "jobs"} on my board`;
    save.disabled = !number;
    boxes.forEach(box => box.update());
    pile.update(rows);
    const left = pile.lines.filter(line => line.job.value === "").length;
    open.textContent = left ? `${left} ${left === 1 ? "PDF is" : "PDFs are"} not sorted yet. What you leave there is not copied.` : "";
  }
  form.addEventListener("change", e => {
    const box = boxes.find(box => box.company === e.target);
    const twin = box && boxes.find(other => other !== box && sameName(other.company.value, box.company.value));
    if (twin && box.company.value.trim()) {    // the same name means the same company, so both become one
      box.jobs.forEach(job => twin.add(job));
      boxes.splice(boxes.indexOf(box), 1);
      box.element.remove();
      twin.company.focus();
    }
    update();
  });
  update();

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const todo = chosen();
    const controls = [save, back, ...form.elements];
    const locked = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    lines.forEach(line => { line.element.draggable = false; });
    try {
      for (const row of todo) {
        status.textContent = `Copying ${row.box.company.value} …`;
        await saveJob(row);
      }
      await saveGeneral(pile);
    } catch (error) {
      controls.forEach((control, i) => { control.disabled = locked[i]; });
      lines.forEach(line => { line.element.draggable = true; });
      rows.filter(row => row.jobId).forEach(row => { row.tick.disabled = row.title.disabled = true; });
      update();
      status.textContent = `${error.message} Nothing is copied twice if you try again.`;
      return;
    }
    await load();
    closeWelcome();
    await showFirstHint();
    showAll();
  });

  showStep("Is this right?", [
    element("p", "", `I found ${files.length} ${files.length === 1 ? "PDF" : "PDFs"}. Please check the marked ones: I only guessed their job from the file name.`),
    element("p", "", "Drag a PDF to another job if it is in the wrong place. To put two companies together, give them the same name."),
    open, save, back, status,
  ], [form]);
}

/** One PDF. In a job it asks what the PDF is, in the pile which job it is for. */
function fileLine(file, kind) {
  const line = {
    file, place: null, sure: true, general: false,
    element: element("div", "file-line", ""), kind: document.createElement("select"), job: document.createElement("select"),
    show() {
      const inJob = Boolean(line.place.tick);
      line.element.replaceChildren(field(file.name, inJob ? line.kind : line.job));
      line.element.classList.toggle("unsure", inJob && !line.sure);
      if (inJob && !line.sure) line.element.append(element("p", "guess", "Guessed. Is this the right job?"));
    },
  };
  line.element.draggable = true;
  line.kind.required = true;    // the browser asks for the missing answer before anything is copied
  line.kind.add(new Option("What is this?", ""));
  for (const [value, text] of Object.entries(KIND)) line.kind.add(new Option(text, value));
  line.kind.add(new Option("Wrong job, sort it again", "move"));
  line.kind.add(new Option("Leave it out", "none"));
  line.kind.value = kind ?? "";
  return line;
}

/** The PDFs that nobody can assign for sure. It is better to ask than to put a letter to the wrong company. */
function unsortedPile() {
  const box = element("fieldset", "company pile", "");
  const list = element("div", "pile-lines", "");
  box.append(element("legend", "", "Not sorted yet"), element("p", "", "Which job are these for? Choose it, or drag the PDF there."), list);
  const pile = {
    element: box, lines: [],
    add(line) {
      line.place = pile;
      pile.lines.push(line);
      list.append(line.element);
      line.show();
    },
    remove(line) { pile.lines.splice(pile.lines.indexOf(line), 1); },
    update(rows) {
      box.hidden = !pile.lines.length;
      for (const line of pile.lines) {
        const before = line.general ? "general" : line.job.value;
        line.general = false;
        line.job.replaceChildren(new Option("Not sorted, leave it out", ""));
        for (const [i, row] of rows.entries()) {
          if (row.jobId || !row.box.company.value.trim()) continue;
          const title = row.title.value.trim();
          line.job.add(new Option(row.box.company.value.trim() + (title && `: ${title}`), `job${i}`));
        }
        line.job.add(new Option("A new job", "new"));
        line.job.add(new Option("General, for several jobs", "general"));
        line.job.value = before === "general" ? "general" : "";
      }
    },
  };
  return pile;
}

/** One company with all of its jobs. */
function companyBox(name) {
  const box = element("fieldset", "company", "");
  const company = Object.assign(document.createElement("input"), { value: name, required: true, autocomplete: "off", placeholder: "Company" });
  company.setAttribute("aria-label", "Company");
  company.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault();    // Enter finishes the name, it does not save everything
    company.blur();
  });
  box.append(company);
  const jobs = [];
  return {
    element: box, company, jobs,
    add(job) {
      job.box = this;
      jobs.push(job);
      box.append(job.element);
    },
    // Disabled fields are not checked, so a company without a chosen job cannot block the button. Once a job is saved, its name is fixed
    update() { company.disabled = !jobs.some(job => job.tick.checked) || jobs.some(job => job.jobId); },
  };
}

/** One job with its files. */
function jobRow(name) {
  const row = element("section", "found-job", "");
  const tick = Object.assign(document.createElement("input"), { type: "checkbox", checked: true });
  tick.setAttribute("aria-label", `Add ${name || "this job"}`);
  const title = Object.assign(document.createElement("input"), { value: name, placeholder: "Job title (optional)", autocomplete: "off" });
  title.setAttribute("aria-label", "Job title");
  const head = element("div", "head", "");
  head.append(tick, title);
  const content = element("div", "content", "");
  const job = {
    element: row, tick, title, files: [], box: null, jobId: null,
    add(line) {
      line.place = job;
      job.files.push(line);
      content.append(line.element);
      line.show();
      show();
    },
    remove(line) {
      job.files.splice(job.files.indexOf(line), 1);
      line.kind.disabled = false;
    },
  };
  // Disabled fields are neither checked nor focused, so an unticked job cannot block the button
  const show = () => {
    content.hidden = !tick.checked;
    for (const control of [title, ...job.files.map(line => line.kind)]) control.disabled = !tick.checked;
  };
  tick.addEventListener("change", show);
  row.append(head, content);
  return job;
}

/** Adds the job, then its PDFs one after the other. What is done is crossed off, so a second try continues there. */
async function saveJob(row) {
  const company = row.box.company.value.trim();
  try {
    const data = { company, title: row.title.value.trim() || "Untitled job" };
    row.jobId ??= (await request("/api/jobs", "POST", data)).id;
  } catch {
    throw new Error(`“${company}” was not saved. Is the server still running?`);
  }
  while (row.files.length) {
    const { file, kind, element: line } = row.files[0];
    if (kind.value !== "none") {
      const query = new URLSearchParams({ kind: kind.value, name: file.name });
      try {
        await request(`/api/jobs/${row.jobId}/documents?${query}`, "POST", file);
      } catch {
        throw new Error(`“${file.name}” was not copied. If it is larger than 25 MB or not a real PDF, choose “Leave it out”.`);
      }
    }
    row.files.shift();
    line.remove();
  }
  row.tick.checked = false;    // finished, so it is not chosen again
  row.element.remove();
  row.box.jobs.splice(row.box.jobs.indexOf(row), 1);
  if (!row.box.jobs.length) row.box.element.remove();
}

/** General documents are stored once and can be ticked for every job later. */
async function saveGeneral(pile) {
  for (const line of pile.lines.filter(line => line.job.value === "general")) {
    try {
      await request(`/api/shared-documents?${new URLSearchParams({ name: line.file.name })}`, "POST", line.file);
    } catch {
      throw new Error(`“${line.file.name}” was not copied. If it is larger than 25 MB or not a real PDF, leave it out.`);
    }
    pile.remove(line);
    line.element.remove();
  }
}

/* ---------- Afterwards: the sorted folder and the originals ---------- */

async function showFirstHint() {
  closeDetails();
  const done = actionButton("save", "Got it", () => { closeDetails(); showAll(); });
  const status = element("p", "", "");
  status.setAttribute("role", "status");
  const openFolder = actionButton("secondary", "Show my sorted folder", async () => {
    const { folder, opened } = await request("/api/sorted-folder", "POST", {});
    status.textContent = opened ? "" : `The sorted copies are in ${folder}`;
  });
  const originals = element("section", "", "");
  if ((await request("/api/originals")).possible) showOriginals(originals);
  details.replaceChildren(
    element("h2", "", "Your board is ready"),
    element("p", "", "Every job starts as an idea. Click a job to set its status, for example to “Sent”."),
    element("p", "", "Drag the cards wherever you like, and drop new PDFs straight onto a job. Right-click a card for more. From now on the board only works with its own copies."),
    element("h3", "", "Sorted on your computer"),
    element("p", "", "The copies of your PDFs now lie in one folder per company, with one folder per job in it."),
    openFolder, status, originals, done,
  );
  details.hidden = false;
  done.focus();
}

/** Offers to clean up. Two steps, because the second one touches your own files. */
function showOriginals(section, text = "Your originals are still where they were. Do you want to put them into the Trash? Choose the folder again, then I check which PDFs have an identical copy.") {
  const status = element("p", "", text);
  status.setAttribute("role", "status");
  const find = actionButton("secondary", "Check my originals …", async () => {
    find.disabled = true;
    status.textContent = "Please choose the folder in the window that opens …";
    try {
      const found = await request("/api/originals/find", "POST", {});
      if (!found.folder) return showOriginals(section);
      if (!found.copied.length) return showOriginals(section, `No PDF in “${found.folder}” has an identical copy here, so nothing will be moved.`);
      askForTrash(section, found);
    } catch {
      showOriginals(section, "The folder could not be read. Nothing was moved.");
    }
  });
  section.replaceChildren(element("h3", "", "Clean up"), status, find);
}

function askForTrash(section, { folder, copied, others }) {
  const list = element("details", "", "");
  list.append(element("summary", "", "Show the names"), ...copied.map(name => element("p", "", name)));
  const move = actionButton("danger", `Move ${copied.length} ${copied.length === 1 ? "PDF" : "PDFs"} to the Trash`, async () => {
    move.disabled = keep.disabled = true;
    try {
      const { moved } = await request("/api/originals/trash", "POST", {});
      const rest = moved < copied.length ? ` ${copied.length - moved} could not be moved and stayed.` : "";
      section.replaceChildren(element("h3", "", "Clean up"), element("p", "", `${moved} moved. You can get them back from the Trash.${rest}`));
    } catch {
      showOriginals(section, "That did not work. Please look into your folder before you try again.");
    }
  });
  const keep = actionButton("secondary", "Keep them", () => showOriginals(section));
  section.replaceChildren(
    element("h3", "", "Clean up"),
    element("p", "", `${copied.length} of ${copied.length + others.length} PDFs in “${folder}” have an identical copy here.`
      + (others.length ? ` The other ${others.length} ${others.length === 1 ? "stays" : "stay"} where ${others.length === 1 ? "it is" : "they are"}.` : "")),
    list, move, keep,
  );
  keep.focus();
}

// A file dropped next to the target would otherwise replace the app in this tab
for (const type of ["dragover", "drop"]) welcome.addEventListener(type, e => e.preventDefault());
