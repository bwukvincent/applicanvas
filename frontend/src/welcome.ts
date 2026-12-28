/* The first steps on an empty board: welcome, choose a folder, clean up afterwards. welcome-check.js is the step in between. */

import { showAll } from "./board.js";
import { recognize } from "./documents.js";
import { byId, details, element, message } from "./elements.js";
import { closeDetails } from "./panel.js";
import { request } from "./state.js";
import type { Status } from "./types.js";
import { filesIn, type FoundPdf, pdfsIn, type PickedFile, showCheckStep, type Sorted } from "./welcome-check.js";

const welcome = byId("welcome");
const inOwnWindow = new URLSearchParams(location.search).has("window");    // window.py opens the board with it, a browser does not

/** Shows one step: the text on the left, what belongs to it on the right. */
export function showStep(title: string, left: Node[], right: Node[]) {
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

export function actionButton(className: string, text: string, onClick: () => void) {
  const button = element("button", className, text);
  button.type = "button";
  button.addEventListener("click", () => onClick());
  return button;
}

export function closeWelcome() {
  welcome.hidden = true;
  welcome.replaceChildren();
}

const EXAMPLES: [company: string, title: string, status: Status, text: string][] = [
  ["Northlight Robotics", "AI Assistants Internship", "ready", "Ready to send"],
  ["Heron Energy", "Automation Internship", "sent", "Sent 5 days ago"],
  ["Boulder Software", "Product Internship", "interview", "Interview"],
  ["Seagull Medtech", "AI Imaging Internship", "idea", "Idea"],
];

export function showWelcome() {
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

export function showFolderStep(problem = "") {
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

  const use = async (read: () => Promise<PickedFile[]>, name: string) => {
    status.textContent = "Reading the folder …";
    let files: FoundPdf[];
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
    let sorted: Sorted;
    try {
      sorted = await request<Sorted>("/api/sort", "POST", files.map(({ file, folder, kind, letter, folder_names }) =>
        ({ name: file.name, folder, kind: kind ?? "unknown", letter, folder_names })));
    } catch {
      showFolderStep("The PDFs could not be sorted. Is the server still running?");
      return;
    }
    if (status.isConnected) showCheckStep(files, sorted);    // otherwise you chose the empty board in the meantime
  };
  input.addEventListener("change", () => {
    const files = [...input.files!].map(file => ({ file, path: file.webkitRelativePath }));
    if (files.length) use(async () => files, files[0].path.split("/")[0]);
    else status.textContent = "This folder is empty. Please choose another one.";
  });
  if (inOwnWindow) input.addEventListener("click", async e => {    // the file window there only takes single files
    e.preventDefault();
    const { folder, files } = await request<{ folder: string | null; files: string[] }>("/api/chosen-folder", "POST", {});
    if (folder !== null) use(() => Promise.all(files.map(async (path, i) => {
      const answer = await fetch(`/api/chosen-folder/${i}`);
      if (!answer.ok) throw new Error(path);
      return { file: new File([await answer.blob()], path.split("/").pop()!), path: `${folder}/${path}` };
    })), folder);
  });
  const single = Object.assign(document.createElement("input"), { type: "file", multiple: true, accept: ".pdf" });
  const pick = element("label", "quiet pick", "Choose single PDFs instead");
  pick.append(single);
  single.addEventListener("change", () => {
    const files = [...single.files!].map(file => ({ file, path: `PDFs/${file.name}` }));
    if (files.length) use(async () => files, "your selection");
  });
  area.addEventListener("dragover", () => area.classList.add("drop"));
  area.addEventListener("dragleave", () => area.classList.remove("drop"));
  area.addEventListener("drop", e => {
    area.classList.remove("drop");
    const entries = [...e.dataTransfer!.items].map(item => item.webkitGetAsEntry()).filter(entry => entry !== null);    // gone after the first await
    if (entries.length === 1 && entries[0].isDirectory) use(() => filesIn(entries[0]), entries[0].name);
    else if (entries.length) use(async () => {
      const files = (await Promise.all(entries.map(filesIn))).flat();
      return files.map(({ file, path }) => ({ file, path: `PDFs/${path}` }));
    }, "your selection");
  });

  showStep("Where are your applications?", [
    element("p", "", "Choose the folder with your cover letters and resumes. It does not have to be tidy: I read which company and job a cover letter is for, and sort the rest by the file names."),
    promise,
    ...inOwnWindow ? [] : [element("p", "small", "Your browser may ask whether you want to upload the files. They only go to this app on your own computer.")],
    actionButton("quiet", "Start with an empty board", closeWelcome),
  ], [area, pick]);
}

export async function showFirstHint() {
  closeDetails();
  const done = actionButton("save", "Got it", () => { closeDetails(); showAll(); });
  const status = element("p", "", "");
  status.setAttribute("role", "status");
  const openFolder = actionButton("secondary", "Show my sorted folder", async () => {
    const { folder, opened } = await request<{ folder: string; opened: boolean }>("/api/sorted-folder", "POST", {});
    status.textContent = opened ? "" : `The sorted copies are in ${folder}`;
  });
  const originals = element("section", "", "");
  if ((await request<{ possible: boolean }>("/api/originals")).possible) showOriginals(originals);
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

/** What the server found in your folder. folder is null if you chose none. */
interface Originals { folder: string | null; copied: string[]; others: string[] }

/** Offers to clean up. Two steps, because the second one touches your own files. */
function showOriginals(section: HTMLElement, text = "Your originals are still where they were. Do you want to put them into the Trash? Choose the folder again, then I check which PDFs have an identical copy.") {
  const status = element("p", "", text);
  status.setAttribute("role", "status");
  const find = actionButton("secondary", "Check my originals …", async () => {
    find.disabled = true;
    status.textContent = "Please choose the folder in the window that opens …";
    try {
      const found = await request<Originals>("/api/originals/find", "POST", {});
      if (!found.folder) return showOriginals(section);
      if (!found.copied.length) return showOriginals(section, `No PDF in “${found.folder}” has an identical copy here, so nothing will be moved.`);
      askForTrash(section, found);
    } catch {
      showOriginals(section, "The folder could not be read. Nothing was moved.");
    }
  });
  section.replaceChildren(element("h3", "", "Clean up"), status, find);
}

function askForTrash(section: HTMLElement, { folder, copied, others }: Originals) {
  const list = element("details", "", "");
  list.append(element("summary", "", "Show the names"), ...copied.map(name => element("p", "", name)));
  const move = actionButton("danger", `Move ${copied.length} ${copied.length === 1 ? "PDF" : "PDFs"} to the Trash`, async () => {
    move.disabled = keep.disabled = true;
    try {
      const { moved } = await request<{ moved: number }>("/api/originals/trash", "POST", {});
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
