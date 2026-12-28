/* "Refresh" and the name of the open folder. */

import { byId, message } from "./elements.js";
import { closeDetails } from "./panel.js";
import { load, request } from "./state.js";

/** What the server changed: names and paths of the files. */
interface Changes { added: string[]; renamed: string[]; removed: string[]; unclear: string[]; missing: string[] }

/** Takes over what you changed in Finder. Only on request, so nothing disappears from the board on its own. */
export async function refreshFromFolder() {
  message.textContent = "Comparing with the folder …";
  try {
    const { added, renamed, removed, unclear, missing } = await request<Changes>("/api/refresh", "POST", {});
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
    message.textContent = (error as Error).message.endsWith("409")
      ? "All files are gone at once, so nothing was changed. Is the folder still in its place?"
      : "The board was not refreshed. Is the server still running?";
  }
}

export async function showFolderName() {
  const { name, path } = await request<{ name: string; path: string }>("/api/folder");
  const label = byId("folder-name");
  label.textContent = name;
  label.title = path;
  document.title = `${name} – Applicanvas`;
}
