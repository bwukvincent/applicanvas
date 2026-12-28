/* Areas: the colored fields behind the cards. */
import { edges, GAP, GRID, showAll, sizeOf } from "./board.js";
import { makeDraggable, snap, startMovingCard } from "./drag.js";
import { details, element, field, iconButton, message, world } from "./elements.js";
import { closeDetails } from "./panel.js";
import { areas, cards, load, request } from "./state.js";
import { trashArea } from "./trash.js";
const COLORS = ["blue", "yellow", "green", "purple", "pink", "gray"];
const areaFacts = ({ title, color, x, y, width, height }) => ({ title, color, x, y, width, height });
export function buildArea(area) {
    area.button = element("section", `area ${area.color}`, "");
    const title = element("button", "", area.title);
    title.dataset.tip = "Drag to move, click to edit";
    const corner = element("div", "corner", "");
    corner.dataset.tip = "Drag to resize";
    area.button.append(title, corner);
    area.button.addEventListener("click", () => showArea(area));
    makeDraggable(area.button, area.button, () => startMovingArea(area));
    makeDraggable(corner, area.button, () => startResizing(area));
    world.append(area.button);
}
/** A card lies on an area if its center does. */
function liesOn(area, card) {
    const x = card.place.x + sizeOf(card).width / 2;
    const y = card.place.y + sizeOf(card).height / 2;
    return x > area.x && x < area.x + area.width && y > area.y && y < area.y + area.height;
}
function startMovingArea(area) {
    const { x, y } = area;
    const passengers = cards.filter(c => liesOn(area, c)).map(card => ({ card, ...startMovingCard(card) }));
    return {
        move(dx, dy) {
            area.x = snap(x + dx);
            area.y = snap(y + dy);
            // Everything moves by the same distance, so the arrangement inside stays as it was
            passengers.forEach(p => p.moveExactly(area.x - x, area.y - y));
        },
        undo() {
            Object.assign(area, { x, y });
            passengers.forEach(p => p.undo());
        },
        save: () => request(`/api/areas/${area.id}`, "PUT", {
            ...areaFacts(area),
            cards: passengers.map(({ card: { id, x, y } }) => ({ id, x, y })),
        }),
        trash: () => trashArea(area),
    };
}
function startResizing(area) {
    const { width, height } = area;
    return {
        move(dx, dy) {
            area.width = Math.max(10 * GRID, snap(width + dx));
            area.height = Math.max(6 * GRID, snap(height + dy));
        },
        undo: () => Object.assign(area, { width, height }),
        save: () => request(`/api/areas/${area.id}`, "PUT", areaFacts(area)),
    };
}
/** A new area goes to the free space on the right, so it never covers anything. */
export async function addArea() {
    const board = cards.length || areas.length ? edges(0) : { right: 0, top: 0 };
    const area = {
        title: "New area", color: COLORS[areas.length % COLORS.length],
        x: snap(board.right + GAP), y: snap(board.top), width: 31 * GRID, height: 24 * GRID,
    };
    try {
        const { id } = await request("/api/areas", "POST", area);
        await load();
        showArea(areas.find(a => a.id === id));
        showAll();
        details.querySelector("input").select();
        message.textContent = "";
    }
    catch {
        message.textContent = "The area was not added. Is the server still running?";
    }
}
function showArea(area) {
    closeDetails();
    area.button.classList.add("selected");
    const close = iconButton("close", "x-lg", "Close", closeDetails);
    const change = async (facts) => {
        try {
            await request(`/api/areas/${area.id}`, "PUT", { ...areaFacts(area), ...facts });
            Object.assign(area, facts);
            message.textContent = "";
        }
        catch {
            message.textContent = "The change was not saved. Is the server still running?";
        }
        // Show what is really saved
        area.button.className = `area ${area.color} selected`;
        area.button.querySelector("button").textContent = area.title;
        title.value = area.title;
        colors.querySelectorAll("input").forEach(i => { i.checked = i.value === area.color; });
    };
    const title = Object.assign(document.createElement("input"), { value: area.title, autocomplete: "off" });
    title.addEventListener("change", () => title.value.trim() ? change({ title: title.value.trim() }) : title.value = area.title);
    title.addEventListener("keydown", e => { if (e.key === "Enter")
        title.blur(); });
    const colors = element("fieldset", "colors", "");
    colors.append(element("legend", "", "Color"), ...COLORS.map(color => {
        const input = Object.assign(document.createElement("input"), { type: "radio", name: "color", value: color, checked: color === area.color });
        input.className = color;
        input.setAttribute("aria-label", color);
        input.addEventListener("change", () => change({ color }));
        return input;
    }));
    details.replaceChildren(close, iconButton("", "trash3", "Move to trash", () => trashArea(area)), element("h2", "", "Area"), field("Title", title), colors, element("p", "", "Drag cards onto the area. When you move it, they move along. Drag its lower right corner to resize it."));
    details.hidden = false;
    details.scrollTop = 0;
}
