/* Small building blocks that every part of the page uses. */

export const STATUS = {
  idea: "Idea", ready: "Ready to send", sent: "Sent", interview: "Interview",
  offer: "Offer", rejected: "Rejected", paused: "Paused",
};
export const KIND = { cover_letter: "Cover letter", resume: "Resume", certificate: "Certificate" };

export const map = document.getElementById("map");
export const world = document.getElementById("world");
export const details = document.getElementById("details");
export const message = document.getElementById("message");
export const trashButton = document.getElementById("open-trash");
export const suggestionsButton = document.getElementById("open-suggestions");

export function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;    // textContent instead of innerHTML: text stays text and never becomes code
  return node;
}

/** A symbol from icons.svg. */
export function symbol(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.append(document.createElementNS("http://www.w3.org/2000/svg", "use"));
  svg.firstChild.setAttribute("href", `icons.svg#${name}`);
  return svg;
}

/** A button that only shows a symbol from icons.svg. The tooltip says what it does, also to screen readers. */
export function iconButton(className, icon, tip, onClick) {
  const button = element("button", `icon-button ${className}`, "");
  button.type = "button";    // otherwise it would submit the form it is in
  button.dataset.tip = tip;
  button.setAttribute("aria-label", tip);
  button.append(symbol(icon));
  button.addEventListener("click", onClick);
  return button;
}

export const cardName = card => card.label ? `${card.company}, ${card.label}` : card.company;

export const formatDate = text => new Date(`${text}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function closeDetails() {
  details.hidden = true;
  world.querySelectorAll(".selected").forEach(node => node.classList.remove("selected"));
}

export function field(label, input) {
  const wrapper = element("label", "field", label);
  wrapper.append(input);
  return wrapper;
}

export function sectionTitle(icon, text) {
  const title = element("h3", "", text);
  title.prepend(symbol(icon));
  return title;
}
