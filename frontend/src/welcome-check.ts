/* The onboarding step that checks what was found: which PDF belongs to which job.
   The PDFs are only read. Copies go through the same addresses that the board uses for adding a job and a document. */

import { showAll } from "./board.js";
import type { Recognized } from "./documents.js";
import { element, field, KIND } from "./elements.js";
import { load, request } from "./state.js";
import { actionButton, closeWelcome, showFirstHint, showFolderStep, showStep } from "./welcome.js";

/** A file and where it lies in the folder you chose. */
export interface PickedFile { file: File; path: string }
/** A PDF, its first subfolder and, once the server has read it, what it is. */
export interface FoundPdf extends Partial<Recognized> { file: File; folder: string }
/** The answer of /api/sort. The numbers are positions in the list of files. */
export interface Sorted { jobs: { company: string; job: string; files: { file: number; sure: boolean }[] }[]; unsorted: number[] }

/** One PDF on the page. */
interface Line {
  file: File;
  place: Place | null;    // where it lies now
  sure: boolean;
  general: boolean;
  element: HTMLElement;
  kind: HTMLSelectElement;
  job: HTMLSelectElement;
  show(): void;
}
/** Where a PDF can lie: in a job or on the pile of unsorted ones. */
interface Place {
  element: HTMLElement;
  jobId?: number | null;
  add(line: Line): void;
  remove(line: Line): void;
}
interface Pile extends Place { lines: Line[]; update(rows: JobRow[]): void }
interface JobRow extends Place { tick: HTMLInputElement; title: HTMLInputElement; files: Line[]; box: CompanyBox | null; jobId: number | null }
interface CompanyBox { element: HTMLFieldSetElement; company: HTMLInputElement; jobs: JobRow[]; add(job: JobRow): void; update(): void }

/** All files in a dropped folder and its subfolders, each with its path, like the file dialog delivers them. */
export async function filesIn(entry: FileSystemEntry): Promise<PickedFile[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    return [{ file, path: entry.fullPath.slice(1) }];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const files: PickedFile[] = [];
  while (true) {    // the browser hands over a large folder in portions, an empty one is the end
    const portion = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!portion.length) return files;
    for (const child of portion) files.push(...await filesIn(child));
  }
}

/** The PDFs, each with its first subfolder: "Applications/Heron Energy/2026/CV.pdf" lies in "Heron Energy", a loose one in "". */
export function pdfsIn(files: PickedFile[]) {
  const pdfs: FoundPdf[] = [];
  for (const { file, path } of files) {
    if (!/\.pdf$/i.test(file.name) || file.name.startsWith(".")) continue;
    const parts = path.normalize().split("/");    // normalize: macOS stores ü as two characters
    pdfs.push({ file, folder: parts.length > 2 ? parts[1] : "" });
  }
  // Oldest first, because the board shows the document that was added last as the newest version
  return pdfs.sort((a, b) => a.file.lastModified - b.file.lastModified);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** sorted comes from /api/sort: the jobs with their files, and the files that belong to no job for sure. */
export function showCheckStep(files: FoundPdf[], sorted: Sorted) {
  const form = element("form", "found", "");
  form.id = "found";
  const boxes: CompanyBox[] = [];
  const rows: JobRow[] = [];
  const pile = unsortedPile();
  form.append(pile.element);

  const addRow = (company: string, job: string) => {
    let box = company ? boxes.find(box => sameName(box.company.value, company)) : undefined;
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
  const move = (line: Line, place: Place) => {
    if (line.place === place) return;
    line.place!.remove(line);
    place.add(line);
    line.sure = true;    // now it was you who decided
    line.show();
    update();
  };
  const takesFiles = (place: Place) => {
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
  let dragged: Line | null = null;
  const lines = files.map(({ file, kind }) => {
    const line = fileLine(file, kind);
    line.element.addEventListener("dragstart", e => {
      dragged = line;
      e.dataTransfer!.setData("text/plain", file.name);    // Firefox does not start without data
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
        row.box!.company.focus();
      } else if (choice.startsWith("job")) {
        move(line, rows[Number(choice.slice(3))]);
        line.kind.focus();
      }
    });
    return line;
  });

  const byName = (a: Sorted["jobs"][number], b: Sorted["jobs"][number]) => a.company.localeCompare(b.company) || a.job.localeCompare(b.job);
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
    const controls = [save, back, ...form.elements] as HTMLButtonElement[];
    const locked = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    lines.forEach(line => { line.element.draggable = false; });
    try {
      for (const row of todo) {
        status.textContent = `Copying ${row.box!.company.value} …`;
        await saveJob(row);
      }
      await saveGeneral(pile);
    } catch (error) {
      controls.forEach((control, i) => { control.disabled = locked[i]; });
      lines.forEach(line => { line.element.draggable = true; });
      rows.filter(row => row.jobId).forEach(row => { row.tick.disabled = row.title.disabled = true; });
      update();
      status.textContent = `${(error as Error).message} Nothing is copied twice if you try again.`;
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
function fileLine(file: File, kind?: Recognized["kind"]): Line {
  const line: Line = {
    file, place: null, sure: true, general: false,
    element: element("div", "file-line", ""), kind: document.createElement("select"), job: document.createElement("select"),
    show() {
      const inJob = "tick" in line.place!;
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
function unsortedPile(): Pile {
  const box = element("fieldset", "company pile", "");
  const list = element("div", "pile-lines", "");
  box.append(element("legend", "", "Not sorted yet"), element("p", "", "Which job are these for? Choose it, or drag the PDF there."), list);
  const pile: Pile = {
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
          if (row.jobId || !row.box!.company.value.trim()) continue;
          const title = row.title.value.trim();
          line.job.add(new Option(row.box!.company.value.trim() + (title && `: ${title}`), `job${i}`));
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
function companyBox(name: string): CompanyBox {
  const box = element("fieldset", "company", "");
  const company = Object.assign(document.createElement("input"), { value: name, required: true, autocomplete: "off", placeholder: "Company" });
  company.setAttribute("aria-label", "Company");
  company.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault();    // Enter finishes the name, it does not save everything
    company.blur();
  });
  box.append(company);
  const jobs: JobRow[] = [];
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
function jobRow(name: string): JobRow {
  const row = element("section", "found-job", "");
  const tick = Object.assign(document.createElement("input"), { type: "checkbox", checked: true });
  tick.setAttribute("aria-label", `Add ${name || "this job"}`);
  const title = Object.assign(document.createElement("input"), { value: name, placeholder: "Job title (optional)", autocomplete: "off" });
  title.setAttribute("aria-label", "Job title");
  const head = element("div", "head", "");
  head.append(tick, title);
  const content = element("div", "content", "");
  const job: JobRow = {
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
async function saveJob(row: JobRow) {
  const box = row.box!;
  const company = box.company.value.trim();
  try {
    const data = { company, title: row.title.value.trim() || "Untitled job" };
    row.jobId ??= (await request<{ id: number }>("/api/jobs", "POST", data)).id;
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
  box.jobs.splice(box.jobs.indexOf(row), 1);
  if (!box.jobs.length) box.element.remove();
}

/** General documents are stored once and can be ticked for every job later. */
async function saveGeneral(pile: Pile) {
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
