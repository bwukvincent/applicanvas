/* Cards: add, duplicate, rename, delete. The panel of a company card. */
import { freePlaceNear, place } from "./board.js";
import { savePlace } from "./drag.js";
import { cardName, details, element, field, iconButton, message } from "./elements.js";
import { showDetails } from "./job-details.js";
import { companyFields } from "./job-form.js";
import { closeDetails } from "./panel.js";
import { cards, companies, jobs, load, request } from "./state.js";
import { moveToTrash } from "./trash.js";
export async function moveJob(job, card) {
    try {
        await request(`/api/jobs/${job.id}/card`, "PUT", { card_id: card.id });
    }
    catch {
        message.textContent = "The job was not moved. Is the server still running?";
        return;
    }
    closeDetails();
    await load();
    message.textContent = card.company_id === job.company_id
        ? `“${job.title}” is now on the card “${cardName(card)}”.` : `“${job.title}” now belongs to ${card.company}.`;
}
/** Another card for the same company, right beside it. Jobs exist only once, so it starts empty. */
export async function duplicateCard(card) {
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
    }
    catch {
        message.textContent = "The card was not added. Is the server still running?";
    }
}
export function editLabel(cardId) {
    showDetails(cards.find(c => c.id === cardId));
    details.querySelector("[name=label]").focus();
}
/** A card for any company, at the place you clicked. */
export function showNewCard(place) {
    closeDetails();
    const form = element("form", "", "");
    form.append(iconButton("close", "x-lg", "Cancel", closeDetails), element("h2", "", "New card"), ...companyFields(), labelField(), element("button", "save", "Add card"));
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            const { id } = await request("/api/cards", "POST", { company: inputOf(form, "company").value, label: inputOf(form, "label").value });
            await savePlace({ id, ...place });
            closeDetails();
            await load();
            message.textContent = "";
        }
        catch {
            message.textContent = "The card was not added. Is the server still running?";
        }
    });
    details.replaceChildren(form);
    details.hidden = false;
    inputOf(form, "company").focus();
}
const inputOf = (form, name) => form.elements.namedItem(name);
function labelField(label = "") {
    const input = Object.assign(document.createElement("input"), { name: "label", autocomplete: "off", value: label, placeholder: "Rejected, Hamburg …" });
    return field("Label (optional)", input);
}
export async function trashCard(card) {
    const isEmpty = !jobs.some(job => job.card_id === card.id);
    const moved = await moveToTrash(`/api/cards/${card.id}`, `All jobs on the card “${cardName(card)}” are`);
    if (moved && isEmpty)
        message.textContent = `The empty card “${cardName(card)}” is deleted.`;
}
/** Changes the name of the company and the label of this card. The name of another company puts both together. */
export function cardForm(card) {
    const form = element("form", "", "");
    const save = element("button", "save", "Save");
    const twin = (name) => companies.find(c => c.id !== card.company_id && c.name.toLowerCase() === name.toLowerCase());
    form.append(...companyFields(card.company, name => twin(name) ? `“${twin(name).name}” is already on your board. Both become one company, cards with a label stay separate.` : ""), labelField(card.label ?? ""), save, element("p", "help", "The name counts for all cards of this company, the label only for this one. Move jobs by dragging them from card to card."));
    const another = element("button", "second", "Duplicate card, without jobs");
    another.type = "button";
    another.addEventListener("click", () => duplicateCard(card));
    form.append(another);
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        save.disabled = true;
        const company = inputOf(form, "company"), label = inputOf(form, "label");
        try {
            await request(`/api/cards/${card.id}/label`, "PUT", { label: label.value });
            if (company.value.trim() !== card.company)
                await request(`/api/companies/${card.company_id}/name`, "PUT", { name: company.value });
        }
        catch {
            save.disabled = false;
            message.textContent = "The card was not saved. Is the server still running?";
            return;
        }
        message.textContent = "";
        await load();
        const saved = cards.find(c => c.id === card.id); // gone, if its jobs moved to the card of the other company
        if (saved)
            showDetails(saved);
        else
            closeDetails();
    });
    return form;
}
