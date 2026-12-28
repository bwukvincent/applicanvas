/* The trash: put in, restore, delete for good. */
import { fileName } from "./documents.js";
import { details, element, iconButton, message } from "./elements.js";
import { showDetails } from "./job-details.js";
import { closeDetails, isUnfolded } from "./panel.js";
import { jobs, load, request, trash } from "./state.js";
/** Asks no question first, because everything can be restored. Returns whether it worked. */
export async function moveToTrash(address, what) {
    try {
        await request(address, "DELETE");
        if (!isUnfolded())
            closeDetails(); // an unfolded job stays open, unless it is the one in the trash now
        await load();
        message.textContent = `${what} in the trash. You can restore everything there.`;
        return true;
    }
    catch {
        message.textContent = "Nothing was moved to the trash. Is the server still running?";
        return false;
    }
}
export const trashJob = (job) => moveToTrash(`/api/jobs/${job.id}`, `“${job.title}” is`);
export const trashArea = (area) => moveToTrash(`/api/areas/${area.id}`, `The area “${area.title}” is`);
export async function trashDocument(job, doc) {
    if (await moveToTrash(`/api/documents/${doc.id}`, `“${fileName(doc)}” is`))
        showDetails(jobs.find(j => j.id === job.id));
}
export function showTrash() {
    closeDetails();
    const close = iconButton("close", "x-lg", "Close", closeDetails);
    details.replaceChildren(close, element("h2", "", "Trash"));
    if (!trash.jobs.length && !trash.documents.length && !trash.areas.length)
        details.append(element("p", "", "The trash is empty."));
    if (trash.jobs.length) {
        details.append(element("h3", "", "Jobs"), ...trash.jobs.map(job => trashRow(job.title, job.company, job.days_left, `/api/trash/jobs/${job.id}`)));
    }
    if (trash.documents.length) {
        details.append(element("h3", "", "Documents"), ...trash.documents.map(doc => trashRow(fileName(doc), `${doc.company}: ${doc.job}`, doc.days_left, `/api/trash/documents/${doc.id}`)));
    }
    if (trash.areas.length) {
        details.append(element("h3", "", "Areas"), ...trash.areas.map(area => trashRow(area.title, "Area", area.days_left, `/api/trash/areas/${area.id}`)));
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
        }
        catch {
            restore.disabled = remove.disabled = false;
            message.textContent = "That did not work. Is the server still running?";
        }
    };
    restore.addEventListener("click", () => act(`${address}/restore`, "POST"));
    remove.addEventListener("click", () => {
        if (confirm(`Delete “${name}” for good? This cannot be undone.`))
            act(address, "DELETE");
    });
    row.append(element("b", "", name), element("p", "", `${origin}, ${days} ${days === 1 ? "day" : "days"} left`), restore, remove);
    return row;
}
