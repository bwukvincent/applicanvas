/* What the board knows: the data from the server, and how it is loaded. */
import { build, place } from "./board.js";
import { suggestionsButton, trashButton } from "./elements.js";
export let companies = [];
export let cards = []; // the tiles on the board. Each one belongs to a company, and a company can have several
export let jobs = [];
export let areas = []; // fields you draw on the board, they lie behind the cards
export let suggestions = [];
export let trash = { jobs: [], documents: [], areas: [] };
export let sharedDocuments = []; // each one is stored once and can be ticked for many jobs
/** T is what the server answers, see types.ts. */
export async function request(address, method = "GET", data) {
    const isFile = data instanceof File;
    const response = await fetch(address, {
        method,
        headers: data ? { "Content-Type": isFile ? "application/pdf" : "application/json" } : {},
        body: data && !isFile ? JSON.stringify(data) : data,
    });
    if (!response.ok)
        throw new Error(`${method} ${address}: ${response.status}`);
    return response.status === 204 ? null : response.json();
}
export async function load() {
    [companies, cards, jobs, trash, sharedDocuments, areas] = await Promise.all(["/api/companies", "/api/cards", "/api/jobs", "/api/trash", "/api/shared-documents", "/api/areas"].map(address => request(address)));
    trashButton.querySelector("span").textContent = String(trash.jobs.length + trash.documents.length + trash.areas.length || "");
    await loadSuggestions();
    build();
    place();
}
/** Without suggestions the button is hidden, so the app looks the same if you never use a language model. */
export async function loadSuggestions() {
    suggestions = await request("/api/suggestions");
    suggestionsButton.hidden = !suggestions.length;
    suggestionsButton.querySelector("span").textContent = String(suggestions.length);
}
