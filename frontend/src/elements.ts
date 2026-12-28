/* Small building blocks that every part of the page uses. */

import type { Card } from "./types.js";

export const STATUS = {
  idea: "Idea", ready: "Ready to send", sent: "Sent", interview: "Interview",
  offer: "Offer", rejected: "Rejected", paused: "Paused",
};
export const KIND = { cover_letter: "Cover letter", resume: "Resume", certificate: "Certificate" };

/** For elements that index.html always has. */
export const byId = (id: string) => document.getElementById(id)!;

export const map = byId("map");
export const world = byId("world");
export const details = byId("details");
export const message = byId("message");
export const trashButton = byId("open-trash");
export const suggestionsButton = byId("open-suggestions");

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className: string, text: string | number): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = String(text);    // textContent instead of innerHTML: text stays text and never becomes code
  return node;
}

/** A symbol from icons.svg. */
export function symbol(name: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `icons.svg#${name}`);
  svg.append(use);
  return svg;
}

/** A button that only shows a symbol from icons.svg. The tooltip says what it does, also to screen readers. */
export function iconButton(className: string, icon: string, tip: string, onClick: () => void) {
  const button = element("button", `icon-button ${className}`, "");
  button.type = "button";    // otherwise it would submit the form it is in
  button.dataset.tip = tip;
  button.setAttribute("aria-label", tip);
  button.append(symbol(icon));
  button.addEventListener("click", () => onClick());
  return button;
}

export const cardName = (card: Card) => card.label ? `${card.company}, ${card.label}` : card.company;

export const formatDate = (text: string) => new Date(`${text}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function field(label: string, input: HTMLElement) {
  const wrapper = element("label", "field", label);
  wrapper.append(input);
  return wrapper;
}

export function sectionTitle(icon: string, text: string) {
  const title = element("h3", "", text);
  title.prepend(symbol(icon));
  return title;
}
