/* Start: connects the buttons and loads the board. */

import { addArea } from "./areas.js";
import { place, showAll } from "./board.js";
import { message, suggestionsButton, trashButton } from "./elements.js";
import { showJobForm, showSuggestions } from "./job-form.js";
import { closeDetails } from "./panel.js";
import { refreshFromFolder, showFolderName } from "./refresh.js";
import { showSharedDocuments } from "./shared-documents.js";
import { cards, load, loadSuggestions, request, suggestions, trash } from "./state.js";
import "./theme.js";
import { showTrash } from "./trash.js";
import { showWelcome } from "./welcome.js";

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

// A file dropped next to a job must not replace the whole page
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => e.preventDefault());

// The height of a card depends on the font, so arrange once more when it has arrived
load().then(() => document.fonts.ready).then(() => {
  place();
  showAll();
  if (!cards.length && !suggestions.length && !trash.jobs.length) showWelcome();    // an area alone is not a start yet
}).catch(() => { message.textContent = "The data could not be loaded."; });
showFolderName().catch(() => {});
