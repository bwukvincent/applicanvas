/* The board: arranges the cards, draws them, moves and zooms the view. */
import { buildArea } from "./areas.js";
import { acceptFiles, showUpload } from "./documents.js";
import { makeDraggable, snap, startCarryingJob, startMovingCard } from "./drag.js";
import { details, element, map, world } from "./elements.js";
import { shortStatus, showDetails } from "./job-details.js";
import { cardMenu, jobMenu, openMenuOn } from "./menu.js";
import { closeDetails, isUnfolded, keepUnfolded } from "./panel.js";
import { areas, cards, jobs } from "./state.js";
export let view = { x: 0, y: 0, zoom: 1 }; // which part of the map is visible
export const GRID = 24; // distance between the dots, cards snap to them
export const GAP = 2 * GRID;
export const HEADER = 76; // room for the title at the top of the window
/** The size of a card. While a job is unfolded in it, the size from before counts, so that nothing else moves. */
export const sizeOf = (card) => card.folded ?? { width: card.button.offsetWidth, height: card.button.offsetHeight };
/** Fills columns from the left: every card goes to the column that is the shortest so far. */
function arrange() {
    if (!cards.length)
        return;
    const { width } = sizeOf(cards[0]);
    const area = cards.reduce((sum, c) => sum + (width + GAP) * (sizeOf(c).height + GAP), 0);
    const count = Math.max(1, Math.round(Math.sqrt(area * 1.6) / (width + GAP))); // about as wide as a screen
    const heights = Array(Math.min(count, cards.length)).fill(0);
    // In the order they were added, so that a new card does not push the others around. The server sends them like that
    for (const card of cards) {
        const column = heights.indexOf(Math.min(...heights));
        const calculated = { x: column * (width + GAP), y: heights[column] };
        // Moved cards keep their column slot, otherwise all others would jump after every move
        heights[column] += Math.ceil((sizeOf(card).height + GAP) / GRID) * GRID;
        card.place = card.x == null || card.y == null ? calculated : { x: card.x, y: card.y };
    }
}
/** The free place that is closest to this card: beside it, below it, then further away. */
export function freePlaceNear(card, newCard) {
    const box = (place, { width, height }) => ({ ...place, right: place.x + width, bottom: place.y + height });
    const others = cards.filter(c => c !== newCard).map(c => box(c.place, sizeOf(c)));
    const isFree = (place) => {
        const mine = box(place, sizeOf(newCard));
        return others.every(o => mine.x >= o.right || mine.right <= o.x || mine.y >= o.bottom || mine.bottom <= o.y);
    };
    const { x, y } = card.place;
    const wide = sizeOf(card).width + GAP;
    const below = sizeOf(card).height + GAP;
    const places = [];
    for (let step = 1; step <= 40; step++)
        places.push([step * wide, 0], [0, below + (step - 1) * 4 * GRID], [-step * wide, 0]);
    const place = places.map(([dx, dy]) => ({ x: snap(x + dx), y: snap(y + dy) })).find(isFree);
    return place ?? { x: snap(edges(0).right + GAP), y: snap(y) };
}
/** Creates the areas and the cards with their jobs. */
export function build() {
    world.replaceChildren();
    areas.forEach(buildArea); // first, so that they lie behind the cards
    for (const card of cards) {
        card.button = element("section", "card", "");
        const name = element("button", "name", card.company);
        if (card.label)
            name.append(element("span", "label", card.label));
        name.dataset.tip = "Drag to move, click to rename, right-click for more";
        name.addEventListener("click", () => showDetails(card));
        card.button.append(name);
        const own = jobs.filter(j => j.card_id === card.id);
        if (!own.length)
            card.button.append(element("p", "empty", "Drag jobs here"));
        for (const job of own) {
            job.button = element("button", `job ${job.status}`, "");
            job.button.append(element("b", "", job.title), element("span", "", shortStatus(job)));
            job.button.addEventListener("click", () => showDetails(job));
            makeDraggable(job.button, job.button, () => startCarryingJob(job));
            acceptFiles(job.button, files => showUpload(job, files));
            openMenuOn(job.button, () => jobMenu(job));
            card.button.append(job.button);
        }
        makeDraggable(card.button, card.button, () => startMovingCard(card));
        openMenuOn(card.button, () => cardMenu(card));
        world.append(card.button);
    }
    keepUnfolded();
}
/** Puts every area and every card in its place. */
export function place() {
    arrange();
    for (const area of areas) {
        for (const side of ["width", "height"])
            area.button.style[side] = `${area[side]}px`;
        area.button.style.left = `${area.x}px`;
        area.button.style.top = `${area.y}px`;
    }
    for (const { button, place } of cards) {
        button.style.left = `${place.x}px`;
        button.style.top = `${place.y}px`;
    }
}
function applyView(flying = false) {
    map.classList.toggle("flying", flying);
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    // The dots move and zoom with the board. Zoomed out, only every fourth one is left
    const dots = GRID * view.zoom * (view.zoom < 0.5 ? 4 : 1);
    map.style.backgroundSize = `${dots}px ${dots}px`;
    map.style.backgroundPosition = `${view.x - dots / 2}px ${view.y - dots / 2}px`;
}
export function jumpTo(next) {
    view = next;
    applyView();
}
/** Moves the board there in one smooth motion. */
export function flyTo(next) {
    view = next;
    applyView(true);
}
function zoomBy(factor, mouseX, mouseY) {
    const zoom = Math.min(2, Math.max(0.15, view.zoom * factor));
    const f = zoom / view.zoom; // the point under the mouse should stay where it is
    view = { x: mouseX - (mouseX - view.x) * f, y: mouseY - (mouseY - view.y) * f, zoom };
    applyView();
}
/** The rectangle around everything on the board. */
export function edges(margin) {
    const boxes = [
        ...areas.map(a => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
        ...cards.map(c => ({ ...c.place, ...sizeOf(c) })),
    ];
    return {
        left: Math.min(...boxes.map(b => b.x)) - margin,
        top: Math.min(...boxes.map(b => b.y)) - margin,
        right: Math.max(...boxes.map(b => b.x + b.width)) + margin,
        bottom: Math.max(...boxes.map(b => b.y + b.height)) + margin,
    };
}
export function showAll() {
    if (isUnfolded())
        closeDetails();
    if (!cards.length && !areas.length)
        return;
    const { left, top, right, bottom } = edges(GAP);
    const width = innerWidth - (details.hidden ? 0 : details.offsetWidth % innerWidth); // only the part the details leave free
    const zoom = Math.min(1.2, width / (right - left), (innerHeight - HEADER) / (bottom - top));
    view = {
        x: width / 2 - (left + right) / 2 * zoom,
        y: HEADER + (innerHeight - HEADER) / 2 - (top + bottom) / 2 * zoom,
        zoom,
    };
    applyView();
}
map.addEventListener("pointerdown", e => { if (e.button === 0 && !e.ctrlKey)
    map.setPointerCapture(e.pointerId); });
map.addEventListener("pointermove", e => {
    if (!map.hasPointerCapture(e.pointerId))
        return;
    view.x += e.movementX;
    view.y += e.movementY;
    applyView();
});
let pinch = 0; // the scale so far, 0: nobody is pinching
map.addEventListener("gesturestart", e => { e.preventDefault(); pinch = 1; });
map.addEventListener("gesturechange", e => {
    e.preventDefault();
    const { scale, clientX, clientY } = e;
    zoomBy(scale / pinch, clientX, clientY);
    pinch = scale;
});
map.addEventListener("gestureend", () => { pinch = 0; });
map.addEventListener("wheel", e => {
    e.preventDefault();
    if (pinch)
        return;
    if (e.ctrlKey || e.metaKey)
        zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); // pinching
    else {
        view.x -= e.deltaX;
        view.y -= e.deltaY;
        applyView();
    }
}, { passive: false });
