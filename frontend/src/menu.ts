/* The menu of the right mouse button. */

import { addArea } from "./areas.js";
import { view } from "./board.js";
import { duplicateCard, editLabel, moveJob, showNewCard, trashCard } from "./cards.js";
import { snap } from "./drag.js";
import { byId, cardName, element, iconButton, map } from "./elements.js";
import { showDetails } from "./job-details.js";
import { showJobForm } from "./job-form.js";
import { cards } from "./state.js";
import { hideTip } from "./tooltips.js";
import { trashJob } from "./trash.js";
import type { Card, Job, Point } from "./types.js";

const menu = byId("menu");

type Entry = [icon: string, text: string, onClick: (at: Point) => void];

/** entries are [symbol, tooltip, what a click does]. Without a symbol the text itself is shown, for example the name of a card. */
function showMenu(at: Point, entries: Entry[]) {
  menu.replaceChildren(...entries.map(([icon, text, onClick]) => {
    const choose = () => { menu.hidden = true; hideTip(); onClick(at); };
    const button = icon ? iconButton("", icon, text, choose) : element("button", "", text);
    if (!icon) button.addEventListener("click", choose);
    button.setAttribute("role", "menuitem");
    return button;
  }));
  menu.classList.toggle("names", !entries[0][0]);
  menu.hidden = false;
  menu.style.left = `${Math.min(at.x, innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(at.y, innerHeight - menu.offsetHeight - 8)}px`;
  (menu.firstElementChild as HTMLElement).focus();
}

export function openMenuOn(node: HTMLElement, entries: (e: MouseEvent) => Entry[]) {
  node.addEventListener("contextmenu", e => {
    e.preventDefault();
    e.stopPropagation();    // otherwise the menu of what lies behind would open too
    hideTip();
    // opened with the keyboard there is no pointer, then it opens at the element
    showMenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : node.getBoundingClientRect(), entries(e));
  });
}

menu.addEventListener("keydown", e => {
  const buttons = [...menu.children] as HTMLElement[];
  const steps: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
  const step = steps[e.key];
  if (!step) return;
  e.preventDefault();
  buttons.at((buttons.indexOf(document.activeElement as HTMLElement) + step) % buttons.length)!.focus();
});
addEventListener("keydown", e => { if (e.key === "Escape") menu.hidden = true; });
for (const type of ["pointerdown", "wheel"]) {
  addEventListener(type, e => { if (!menu.contains(e.target as Node)) menu.hidden = true; }, true);    // true: before the board reacts
}
addEventListener("blur", () => { menu.hidden = true; });    // you switched to another window

export const cardMenu = (card: Card): Entry[] => [
  ["copy", "Duplicate card, without jobs", () => duplicateCard(card)],
  ["pencil", "Edit name and label", () => showDetails(card)],
  ["trash3", "Move to trash", () => trashCard(card)],
];

const otherCards = (job: Job) => cards.filter(c => c.company_id === job.company_id && c.id !== job.card_id);

export const jobMenu = (job: Job): Entry[] => [
  ...otherCards(job).length ? [["arrow-left-right", "Move to another card", at =>
    showMenu(at, otherCards(job).map(card => ["", cardName(card), () => moveJob(job, card)]))] satisfies Entry] : [],
  ["window-plus", "Move to a new card", async () => {
    const card = await duplicateCard(cards.find(c => c.id === job.card_id)!);
    if (!card) return;
    await moveJob(job, card);
    editLabel(card.id);
  }],
  ["pencil", "Edit job", () => showJobForm(job)],
  ["trash3", "Move to trash", () => trashJob(job)],
];

openMenuOn(map, e => {
  const place = { x: snap((e.clientX - view.x) / view.zoom), y: snap((e.clientY - view.y) / view.zoom) };
  return [
    ["window-plus", "New card", () => showNewCard(place)],
    ["file-earmark-plus", "Add job", () => showJobForm()],
    ["plus-square-dotted", "Add area", addArea],
  ];
});
