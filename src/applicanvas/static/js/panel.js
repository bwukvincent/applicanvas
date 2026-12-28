/* Where details appear: at the right edge, or for a job in a large window in the middle. */

import { details, map, world } from "./elements.js";
import { jobs } from "./state.js";

let openId = null;    // the job in the window

export const isJobOpen = () => openId !== null;

/** Shows the details in the window. A job that is open already stays open, only its content is new. */
export function openJob(job) {
  if (openId !== job.id) {
    closeDetails();
    openId = job.id;
    drawFrame();
    details.classList.add("arriving");
    details.focus({ preventScroll: true });    // the keyboard goes on from here
  }
  details.scrollTop = 0;
}

function drawFrame() {
  const job = jobs.find(j => j.id === openId);
  details.className = `window ${job.status}`;
  details.hidden = false;
  job.button.classList.add("selected");
}

/** After every load the jobs are new. The window stays open, unless its job is gone. */
export function keepJobOpen() {
  if (!isJobOpen()) return;
  if (jobs.some(job => job.id === openId)) drawFrame();
  else closeDetails();
}

export function closeDetails() {
  details.hidden = true;
  world.querySelectorAll(".selected").forEach(node => node.classList.remove("selected"));
  if (!isJobOpen()) return;
  const id = openId;
  const hadFocus = details.contains(document.activeElement);
  openId = null;
  details.className = "";
  if (hadFocus) jobs.find(job => job.id === id)?.button.focus({ preventScroll: true });
}

// A click on the dimmed board closes the window. "true": before the board reacts to it
map.addEventListener("click", e => {
  if (!isJobOpen()) return;
  e.stopPropagation();
  closeDetails();
}, true);
