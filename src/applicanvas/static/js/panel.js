/* Where details appear: at the right edge, or for a job in a popup next to it, which can grow into a large window. */

import { details, map, world } from "./elements.js";
import { jobs } from "./state.js";

const SPACE = 12;    // around the popup
let opened = null;    // { id: the job, large: whether you asked for everything, frame: "popup" or "window" }

export const isJobOpen = () => opened !== null;
export const isLarge = job => opened?.id === job.id && opened.large;

/**
 * Shows the details of a job. The size is "popup", "large" or, for a form, nothing: forms need the window, but afterwards
 * you are back in the size you came from.
 */
export function openJob(job, size) {
  const isNew = opened?.id !== job.id;
  if (isNew) {
    closeDetails();
    opened = { id: job.id, large: false };
  }
  if (size === "large") opened.large = true;
  opened.frame = size === "popup" ? "popup" : "window";
  drawFrame();
  details.classList.toggle("arriving", isNew);
  if (!details.contains(document.activeElement)) details.focus({ preventScroll: true });    // the keyboard goes on from here
  details.scrollTop = 0;
}

const openedJob = () => jobs.find(job => job.id === opened.id);

function drawFrame() {
  const job = openedJob();
  details.className = `${opened.frame} ${job.status}`;
  details.hidden = false;
  job.button.classList.add("selected");
  placePopup();
}

/** Puts the popup beside its job: on the right, if there is room. It follows when you move the board. */
export function placePopup() {
  if (opened?.frame !== "popup") return details.removeAttribute("style");
  const job = openedJob()?.button.getBoundingClientRect();
  if (!job) return;    // gone, keepJobOpen closes the popup
  const inside = (value, size, room) => Math.max(SPACE, Math.min(value, room - size - SPACE));
  const right = job.right + SPACE, left = job.left - SPACE - details.offsetWidth;
  const x = right + details.offsetWidth + SPACE <= innerWidth || left < SPACE ? right : left;
  details.style.left = `${inside(x, details.offsetWidth, innerWidth)}px`;
  details.style.top = `${inside(job.top - SPACE, details.offsetHeight, innerHeight)}px`;
}

/** After every load the jobs are new. The details stay open, unless their job is gone. */
export function keepJobOpen() {
  if (!isJobOpen()) return;
  if (openedJob()) drawFrame();
  else closeDetails();
}

export function closeDetails() {
  details.hidden = true;
  world.querySelectorAll(".selected").forEach(node => node.classList.remove("selected"));
  if (!isJobOpen()) return;
  const job = openedJob();
  const hadFocus = details.contains(document.activeElement);
  opened = null;
  details.className = "";
  placePopup();
  if (hadFocus) job?.button.focus({ preventScroll: true });
}

addEventListener("resize", placePopup);
new ResizeObserver(placePopup).observe(details);    // the pictures in it load later

// A click on the board closes the details. "true": before the board reacts to it. Beside the popup you can still move the
// board, which is not a click, or go on to another job
let pressed;
map.addEventListener("pointerdown", e => { pressed = e; }, true);
map.addEventListener("click", e => {
  if (!isJobOpen() || (opened.frame === "popup" && e.target.closest(".card"))) return;
  e.stopPropagation();
  if (Math.hypot(e.clientX - pressed.clientX, e.clientY - pressed.clientY) < 6) closeDetails();
}, true);
