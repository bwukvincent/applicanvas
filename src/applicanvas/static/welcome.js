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
    const frame = element("div", "frame", "");
    const card = element("div", `job ${status}`, "");
    card.append(element("b", "", title), element("span", "", text));
    frame.append(element("div", "name", company), card);
    return frame;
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
    "Applicanvas copies the PDFs and never changes the originals. Nothing leaves this computer.",
  );
  const area = element("label", "folder", "");
  const input = Object.assign(document.createElement("input"), { type: "file", webkitdirectory: true });
  const status = element("p", "problem", problem);
  status.setAttribute("role", "status");
  area.append(
    element("strong", "", "Drop your folder here"), element("span", "", "or"),
    element("span", "main", "Choose a folder"), input, status,
  );

  const use = async (read, name) => {
    status.textContent = "Reading the folder …";
    let files;
    try {
      files = await read();
    } catch {
      showFolderStep("The folder could not be read. Please try again.");
      return;
    }
    const groups = groupByFolder(files);
    if (!groups.length) {
      showFolderStep(`There are no PDFs in “${name}”. Please choose another folder.`);
      return;
    }
    const all = groups.flatMap(group => group.files.map(entry => ({ group, entry })));
    for (const [i, { group, entry }] of all.entries()) {    // one after the other, so that a large folder does not fill the memory
      status.textContent = `Reading PDF ${i + 1} of ${all.length} …`;
      const found = await recognize(entry.file, group.folder);
      entry.kind = found.kind;
      if (found.company) Object.assign(group, { company: found.company, job: found.job });    // the newest letter comes last
    }
    if (status.isConnected) showCheckStep(groups);    // otherwise you chose the empty board in the meantime
  };
  input.addEventListener("change", () => {
    const files = [...input.files].map(file => ({ file, path: file.webkitRelativePath }));
    if (files.length) use(async () => files, files[0].path.split("/")[0]);
    else status.textContent = "This folder is empty. Please choose another one.";
  });
  area.addEventListener("dragover", () => area.classList.add("drop"));
  area.addEventListener("dragleave", () => area.classList.remove("drop"));
  area.addEventListener("drop", e => {
    area.classList.remove("drop");
    const entry = e.dataTransfer.items[0]?.webkitGetAsEntry();
    if (entry?.isDirectory) use(() => filesIn(entry), entry.name);
    else status.textContent = "Please drop a whole folder, not single files.";
  });

  showStep("Where are your applications?", [
    element("p", "", "Choose the folder with your cover letters and resumes. It works best with one subfolder per job, named after the company."),
    promise,
    element("p", "small", "Your browser may ask whether you want to upload the files. They only go to this app on your own computer."),
    actionButton("quiet", "Start with an empty board", closeWelcome),
  ], [area]);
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

/** "Applications/Heron Energy/2026/CV.pdf" belongs to Heron Energy: every first subfolder is one job.
    Until a cover letter tells more, the name of the folder is the company. */
function groupByFolder(files) {
  const groups = new Map();
  for (const { file, path } of files) {
    if (!/\.pdf$/i.test(file.name) || file.name.startsWith(".")) continue;
    const [root, ...rest] = path.normalize().split("/");    // normalize: macOS stores ü as two characters
    const loose = rest.length === 1;    // not in a subfolder, so the chosen folder itself gives the name
    const key = loose ? "" : rest[0];
    const folder = loose ? root : rest[0];
    if (!groups.has(key)) groups.set(key, { folder, loose, company: folder, job: "", files: [] });
    groups.get(key).files.push({ file, kind: null });
  }
  // Oldest first, because the board shows the document that was added last as the newest version
  for (const group of groups.values()) group.files.sort((a, b) => a.file.lastModified - b.file.lastModified);
  return [...groups.values()];
}

/* ---------- Step 3: checking what was found ---------- */

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function showCheckStep(groups) {
  const count = groups.reduce((sum, group) => sum + group.files.length, 0);
  const form = element("form", "found", "");
  form.id = "found";
  groups.sort((a, b) => a.loose - b.loose || a.company.localeCompare(b.company) || a.job.localeCompare(b.job));
  const rows = groups.map(group => jobRow(group, groups.length > 1));
  const boxes = [];
  for (const [i, row] of rows.entries()) {
    let box = boxes.find(box => sameName(box.company.value, groups[i].company));
    if (!box) {
      box = companyBox(groups[i].company);
      boxes.push(box);
      form.append(box.element);
    }
    box.add(row);
  }

  const save = element("button", "main", "");
  save.setAttribute("form", form.id);    // the button is on the left, the form on the right
  const back = actionButton("quiet", "Choose another folder", () => showFolderStep());
  const status = element("p", "problem", "");
  status.setAttribute("role", "status");
  const chosen = () => rows.filter(row => row.tick.checked);
  const update = () => {
    const number = chosen().length;
    save.textContent = `Put ${number} ${number === 1 ? "job" : "jobs"} on my board`;
    save.disabled = !number;
    boxes.forEach(box => box.update());
  };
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
    try {
      for (const row of todo) {
        status.textContent = `Copying ${row.box.company.value} …`;
        await saveJob(row);
      }
    } catch (error) {
      controls.forEach((control, i) => { control.disabled = locked[i]; });
      rows.filter(row => row.jobId).forEach(row => { row.tick.disabled = row.title.disabled = true; });
      update();
      status.textContent = `${error.message} Nothing is copied twice if you try again.`;
      return;
    }
    await load();
    closeWelcome();
    showFirstHint();
    showAll();
  });

  showStep("Is this right?", [
    element("p", "", `I found ${count} ${count === 1 ? "PDF" : "PDFs"}. Jobs at the same company share a frame. To put two companies together, give them the same name.`),
    element("p", "", "Untick what does not belong here, and say what a file is where I could not tell."),
    save, back, status,
  ], [form]);
}

/** One company with all of its jobs. */
function companyBox(name) {
  const box = element("fieldset", "company", "");
  const company = Object.assign(document.createElement("input"), { value: name, required: true, autocomplete: "off" });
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

/** One job with its files. severalGroups: then loose files next to the subfolders are rarely a job. */
function jobRow(group, severalGroups) {
  const has = (...kinds) => group.files.some(file => kinds.includes(file.kind));
  const onlyProofs = has("certificate") && !has("cover_letter", "resume");    // a folder of grades is not a job
  const row = element("section", "found-job", "");
  const tick = Object.assign(document.createElement("input"), { type: "checkbox", checked: !onlyProofs && !(group.loose && severalGroups) });
  tick.setAttribute("aria-label", `Add ${group.folder}`);
  const title = Object.assign(document.createElement("input"), { value: group.job, placeholder: "Job title (optional)", autocomplete: "off" });
  title.setAttribute("aria-label", "Job title");
  const head = element("div", "head", "");
  head.append(tick, title);
  const content = element("div", "content", "");
  const files = group.files.map(({ file, kind }) => {
    const select = document.createElement("select");
    select.required = true;    // the browser asks for the missing answer before anything is copied
    select.add(new Option("What is this?", ""));
    for (const [value, text] of Object.entries(KIND)) select.add(new Option(text, value));
    select.add(new Option("Leave it out", "none"));
    select.value = kind ?? "";
    const line = field(file.name, select);
    content.append(line);
    return { file, select, line };
  });
  // Disabled fields are neither checked nor focused, so an unticked job cannot block the button
  const show = () => {
    content.hidden = !tick.checked;
    for (const control of [title, ...files.map(f => f.select)]) control.disabled = !tick.checked;
  };
  tick.addEventListener("change", show);
  show();
  row.append(head, content);
  return { element: row, tick, title, files, box: null, jobId: null };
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
    const { file, select, line } = row.files[0];
    if (select.value !== "none") {
      const query = new URLSearchParams({ kind: select.value, name: file.name });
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

function showFirstHint() {
  closeDetails();
  const done = actionButton("save", "Got it", () => { closeDetails(); showAll(); });
  details.replaceChildren(
    element("h2", "", "Your board is ready"),
    element("p", "", "Every job starts as an idea. Click a card to set its status, for example to “Sent”."),
    element("p", "", "Drag companies wherever you like, and drop new PDFs straight onto a card."),
    done,
  );
  details.hidden = false;
  done.focus();
}

// A file dropped next to the target would otherwise replace the app in this tab
for (const type of ["dragover", "drop"]) welcome.addEventListener(type, e => e.preventDefault());
