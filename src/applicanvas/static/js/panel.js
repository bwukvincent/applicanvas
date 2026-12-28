/* Where details appear: at the right edge, or for a job on the board, where it unfolds at its place in the card. */
import { flyTo, HEADER, jumpTo, place, sizeOf, view } from "./board.js";
import { byId, details, map, world } from "./elements.js";
import { cards, jobs } from "./state.js";
const PEEK = 44; // around the unfolded job the board stays visible, so you see where you are. Also in style.css
/** The open job, the view to return to and the view where the board flew. */
let unfolded = null;
export const isUnfolded = () => unfolded !== null;
/** Shows the details inside the card, in place of the job. The board flies there and returns when you close them. */
export function unfold(job) {
    if (unfolded?.id !== job.id) {
        closeDetails();
        unfolded = { id: job.id, before: { ...view }, view: { ...view } };
        putIntoCard();
        flyTo(viewOfJob());
        unfolded.view = { ...view };
        details.classList.add("arriving");
        details.focus({ preventScroll: true }); // the keyboard goes on from here, because the job itself is hidden now
    }
    details.scrollTop = 0;
}
/** True as long as you have not moved the board yourself since it flew to the job. */
const isInPlace = () => ["x", "y", "zoom"].every(key => view[key] === unfolded.view[key]);
/** After every load the cards are new nodes. An open job unfolds in the new one, without another flight. */
export function keepUnfolded() {
    if (!unfolded)
        return;
    if (!jobs.some(job => job.id === unfolded.id))
        return closeDetails();
    const inPlace = isInPlace();
    putIntoCard();
    if (inPlace)
        follow();
}
/** Keeps the job where it is on the screen, for example when it moved within its card. */
function follow() {
    jumpTo(viewOfJob());
    unfolded.view = { ...view };
}
function putIntoCard() {
    const job = jobs.find(j => j.id === unfolded.id);
    const card = cards.find(c => c.id === job.card_id);
    card.folded = sizeOf(card); // the other cards keep their places, however large this one is now
    card.button.classList.add("open");
    world.classList.add("focused");
    details.className = `on-board ${job.status}`;
    details.hidden = false;
    job.button.hidden = true;
    job.button.after(details);
    place();
}
/** The view that shows the job in the middle, below the title of the app. */
function viewOfJob() {
    const card = details.closest(".card");
    return {
        x: (innerWidth - details.offsetWidth) / 2 - card.offsetLeft - details.offsetLeft,
        y: HEADER + PEEK - card.offsetTop - details.offsetTop,
        zoom: 1,
    };
}
/** Puts the details back to the right edge and the job back into its card. */
function fold() {
    unfolded = null;
    details.className = "";
    byId("view-tools").before(details); // style.css moves what follows aside
    world.classList.remove("focused");
    for (const card of cards) {
        delete card.folded;
        card.button.classList.remove("open");
    }
    for (const job of jobs)
        job.button.hidden = false;
}
export function closeDetails() {
    details.hidden = true;
    world.querySelectorAll(".selected").forEach(node => node.classList.remove("selected"));
    if (!unfolded)
        return;
    const { id, before } = unfolded;
    const inPlace = isInPlace();
    const hadFocus = details.contains(document.activeElement);
    fold();
    if (inPlace)
        flyTo(before); // otherwise you are somewhere else on purpose
    if (hadFocus)
        jobs.find(job => job.id === id)?.button.focus({ preventScroll: true });
}
// Inside the card, but not a part of it: no dragging and no menu of the card
for (const type of ["pointerdown", "contextmenu"])
    details.addEventListener(type, e => { if (unfolded)
        e.stopPropagation(); });
// The wheel scrolls the details. Pinching (ctrlKey) still zooms the board
details.addEventListener("wheel", e => { if (unfolded && !e.ctrlKey)
    e.stopPropagation(); }, { passive: true });
addEventListener("resize", () => { if (unfolded && isInPlace())
    follow(); });
// A click beside the cards closes the job, also on an area. "true": before the area reacts. Moving the board is not a click
let pressed;
map.addEventListener("pointerdown", e => { pressed = e; }, true);
map.addEventListener("click", e => {
    if (!unfolded || e.target.closest(".card"))
        return;
    e.stopPropagation();
    if (Math.hypot(e.clientX - pressed.clientX, e.clientY - pressed.clientY) < 6)
        closeDetails();
}, true);
