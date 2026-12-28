/* What the board knows: the data from the server, and how it is loaded. */

import { build, place } from "./board.js";
import { suggestionsButton, trashButton } from "./elements.js";
import type { Area, Card, Company, Job, SharedDocument, Suggestion, Trash } from "./types.js";

export let companies: Company[] = [];
export let cards: Card[] = [];    // the tiles on the board. Each one belongs to a company, and a company can have several
export let jobs: Job[] = [];
export let areas: Area[] = [];    // fields you draw on the board, they lie behind the cards
export let suggestions: Suggestion[] = [];
export let trash: Trash = { jobs: [], documents: [], areas: [] };
export let sharedDocuments: SharedDocument[] = [];    // each one is stored once and can be ticked for many jobs

/** T is what the server answers, see types.ts. */
export async function request<T = null>(address: string, method = "GET", data?: unknown): Promise<T> {
  const isFile = data instanceof File;
  const response = await fetch(address, {
    method,
    headers: data ? { "Content-Type": isFile ? "application/pdf" : "application/json" } : {},
    body: data && !isFile ? JSON.stringify(data) : data as File | undefined,
  });
  if (!response.ok) throw new Error(`${method} ${address}: ${response.status}`);
  return response.status === 204 ? null as T : response.json();
}

export async function load() {
  [companies, cards, jobs, trash, sharedDocuments, areas] = await Promise.all(
    ["/api/companies", "/api/cards", "/api/jobs", "/api/trash", "/api/shared-documents", "/api/areas"].map(address => request(address)),
  ) as unknown as [Company[], Card[], Job[], Trash, SharedDocument[], Area[]];
  trashButton.querySelector("span")!.textContent = String(trash.jobs.length + trash.documents.length + trash.areas.length || "");
  await loadSuggestions();
  build();
  place();
}

/** Without suggestions the button is hidden, so the app looks the same if you never use a language model. */
export async function loadSuggestions() {
  suggestions = await request<Suggestion[]>("/api/suggestions");
  suggestionsButton.hidden = !suggestions.length;
  suggestionsButton.querySelector("span")!.textContent = String(suggestions.length);
}
