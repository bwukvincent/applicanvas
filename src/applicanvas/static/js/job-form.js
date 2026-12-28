/* The form for a new job, for changing one and for checking a suggestion. */
import { showAll } from "./board.js";
import { details, element, field, formatDate, iconButton, message, STATUS } from "./elements.js";
import { showDetails } from "./job-details.js";
import { closeDetails, unfold } from "./panel.js";
import { companies, jobs, load, loadSuggestions, request, suggestions } from "./state.js";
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
function factField([name, label, type], job) {
    const input = document.createElement(type === "textarea" ? "textarea" : "input");
    if (input instanceof HTMLInputElement)
        input.type = type;
    if (input instanceof HTMLInputElement && type === "number")
        input.min = "1";
    input.name = name;
    input.autocomplete = "off";
    input.required = name === "title";
    input.value = String(job?.[name] ?? "");
    return field(label, input);
}
const newCompanyHint = (name) => companies.some(c => c.name.toLowerCase() === name.toLowerCase())
    ? "" : `“${name}” is new and will be added to your companies.`;
/** The company field. The browser suggests known companies while you type, any other name is allowed too. */
export function companyFields(name = "", explain = newCompanyHint) {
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
    input.dispatchEvent(new Event("input")); // shows the hint for a name that is already filled in
    return [field("Company", input), known, hint];
}
function statusField() {
    const select = Object.assign(document.createElement("select"), { name: "status" });
    for (const [value, text] of Object.entries(STATUS))
        select.add(new Option(text, value));
    return field("Status", select);
}
/** Without a job the form adds a new one, with a job it edits that one. A suggestion fills in a new one. */
export function showJobForm(job, suggestion) {
    if (!job)
        closeDetails();
    const form = element("form", "", "");
    const save = element("button", "save", "Save job");
    const cancel = iconButton("close", "x-lg", "Cancel", () => {
        if (suggestion)
            showSuggestions();
        else if (job)
            showDetails(job);
        else
            closeDetails();
    });
    form.append(cancel, element("h2", "", job ? "Edit job" : suggestion ? "Check suggestion" : "Add job"));
    if (suggestion)
        form.append(element("p", "", "A language model filled this in and can be wrong. Compare it with the posting."));
    form.append(...companyFields(job?.company ?? suggestion?.company));
    if (!job)
        form.append(statusField());
    form.append(...FACTS.map(fact => factField(fact, job ?? suggestion)), save);
    form.addEventListener("submit", async (e) => {
        e.preventDefault(); // stay on the page instead of loading a new one
        save.disabled = true;
        const data = Object.fromEntries(new FormData(form));
        if (suggestion)
            data.suggestion = suggestion.id; // the server removes it together with saving the job
        let id = job?.id;
        try {
            if (job)
                await request(`/api/jobs/${id}`, "PUT", data);
            else
                ({ id } = await request("/api/jobs", "POST", data));
        }
        catch {
            save.disabled = false; // the form stays open, nothing you typed is lost
            message.textContent = "The job was not saved. Is the link complete (https://…), and is the server still running?";
            return;
        }
        message.textContent = "";
        await load();
        if (!job)
            showAll(); // first, so that the board returns to this view with the new job on it
        showDetails(jobs.find(j => j.id === id));
    });
    details.replaceChildren(form);
    if (job)
        unfold(job);
    else
        details.hidden = false;
    details.scrollTop = 0;
    form.querySelector("input").focus();
}
export function showSuggestions() {
    closeDetails();
    details.replaceChildren(iconButton("close", "x-lg", "Close", closeDetails), element("h2", "", "Suggested jobs"), element("p", "", "Nothing here is on your board yet."), ...suggestions.map(suggestion => {
        const row = element("div", "trashed", "");
        const check = element("button", "", "Check");
        const dismiss = element("button", "danger", "Dismiss");
        dismiss.dataset.tip = "Deletes the suggestion for good";
        check.addEventListener("click", () => showJobForm(null, suggestion));
        dismiss.addEventListener("click", async () => {
            try {
                await request(`/api/suggestions/${suggestion.id}`, "DELETE");
                await loadSuggestions();
            }
            catch {
                message.textContent = "The suggestion was not dismissed. Is the server still running?";
                return;
            }
            message.textContent = "";
            if (suggestions.length)
                showSuggestions();
            else
                closeDetails();
        });
        const origin = `${suggestion.company}, suggested ${formatDate(suggestion.created_on)}`;
        row.append(element("b", "", suggestion.title), element("p", "", origin), check, dismiss);
        return row;
    }));
    details.hidden = false;
    details.scrollTop = 0;
}
