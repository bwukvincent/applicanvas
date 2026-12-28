/* The panel of the shared documents: list, rename, add. */
import { fileName, onlyPdfs, sharedRow, uploadArea } from "./documents.js";
import { details, element, field, iconButton, message } from "./elements.js";
import { closeDetails } from "./panel.js";
import { jobs, load, request, sharedDocuments } from "./state.js";
export function showSharedDocuments() {
    closeDetails();
    const close = iconButton("close", "x-lg", "Close", closeDetails);
    const title = element("h2", "", "Shared documents");
    title.dataset.tip = "For every job: grades, enrollment and other proofs. Files you put into the folder yourself appear after Refresh.";
    details.replaceChildren(close, title, ...sharedDocuments.map(doc => {
        const count = jobs.filter(job => job.shared_documents.includes(doc.id)).length;
        const row = sharedRow(doc);
        row.append(element("em", "", `${count} ${count === 1 ? "job" : "jobs"}`));
        row.append(iconButton("", "pencil", "Rename", () => showRename(row, doc)));
        return row;
    }), uploadArea(uploadShared));
    details.hidden = false;
    details.scrollTop = 0;
}
/** Renames the file itself, so the next upload uses the new name too. */
function showRename(row, doc) {
    const form = element("form", "document", "");
    const input = Object.assign(document.createElement("input"), { name: "name", value: fileName(doc).replace(/\.pdf$/i, ""), required: true, autocomplete: "off" });
    form.append(field("New name", input), element("button", "save", "Save name"), element("p", "help", "Umlauts and accents are spelled out, because some job portals reject them."));
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            await request(`/api/shared-documents/${doc.id}/name`, "PUT", { name: input.value });
            await load();
            message.textContent = "";
            showSharedDocuments();
        }
        catch {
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
        }
        catch {
            failed = file.name;
            break;
        }
    }
    if (failed)
        message.textContent = `“${failed}” was not saved. Is it a PDF under 25 MB, and is the server still running?`;
    try {
        await load();
    }
    catch {
        return;
    } // the message above already says what is wrong
    showSharedDocuments();
}
