/* Dragging: moving cards, carrying a job to another card or a thing to the trash. */

import { GRID, place, view } from "./board.js";
import { moveJob, trashCard } from "./cards.js";
import { details, message, trashButton, world } from "./elements.js";
import { cards, request } from "./state.js";
import { hideTip } from "./tooltips.js";
import { trashJob } from "./trash.js";
import type { Card, Job } from "./types.js";

/** What one drag does, see makeDraggable. */
export interface Drag {
  move(dx: number, dy: number, e: PointerEvent): void;
  undo(): void;
  save?(): Promise<unknown>;
  trash?(): Promise<unknown>;
  drop?(): Promise<unknown>;
}

export const snap = (value: number) => Math.round(value / GRID) * GRID;

export const savePlace = (card: Pick<Card, "id" | "x" | "y">) => request(`/api/cards/${card.id}/position`, "PUT", { x: card.x, y: card.y });

export function startMovingCard(card: Card) {
  const { place: from, x, y } = card;
  return {
    move(dx: number, dy: number) { card.x = snap(from.x + dx); card.y = snap(from.y + dy); },
    moveExactly(dx: number, dy: number) { card.x = from.x + dx; card.y = from.y + dy; },
    undo() { card.x = x; card.y = y; },
    save: () => savePlace(card),
    trash: () => trashCard(card),
  };
}

/**
 * Lets you drag a node by its handle. start() runs when you press the mouse and returns what this drag does:
 * move(dx, dy) in board units, undo(), save() and, if it may end in the trash, trash(). Without save() everything
 * goes back to its place, and drop() decides what happens. A short click still opens what is under the mouse.
 */
export function makeDraggable(handle: HTMLElement, node: HTMLElement, start: () => Drag) {
  let dragged = false;

  handle.addEventListener("pointerdown", down => {
    if (down.button !== 0 || down.ctrlKey) return;    // on a Mac, Ctrl and a click is a right-click
    down.stopPropagation();    // otherwise whatever lies behind would move as well
    const drag = start();
    dragged = false;

    // Listen on the whole window, because a fast mouse leaves the node. "end" switches all three off again
    const end = new AbortController();
    const listen = (type: "pointermove" | "pointercancel" | "pointerup", react: (e: PointerEvent) => void) => addEventListener(type, e => {
      if (e.pointerId === down.pointerId) react(e);
    }, { signal: end.signal });

    listen("pointermove", e => {
      const dx = e.clientX - down.clientX, dy = e.clientY - down.clientY;
      if (!dragged && Math.hypot(dx, dy) < 6) return;    // a small tremble is still a click
      dragged = true;
      node.classList.add("dragged");
      hideTip();
      drag.move(dx / view.zoom, dy / view.zoom, e);
      place();
      showTrashTarget(Boolean(drag.trash), e);
    });
    listen("pointercancel", () => {
      end.abort();
      node.classList.remove("dragged");
      showTrashTarget(false);
      drag.undo();
      place();
    });
    listen("pointerup", async e => {
      end.abort();
      node.classList.remove("dragged");
      showTrashTarget(false);
      if (!dragged) return;
      setTimeout(() => { dragged = false; });    // after the click that the browser reports now
      const intoTrash = drag.trash && isOver(trashButton, e);
      if (intoTrash || !drag.save) {
        drag.undo();    // first back to the old place, so that it is there again after a restore
        place();
        if (intoTrash) await drag.trash!();
        else await drag.drop?.();
        return;
      }
      try {
        await drag.save();
        message.textContent = "";
      } catch {
        drag.undo();    // not saved, so do not pretend it was
        place();
        message.textContent = "The change on the board was not saved. Is the server still running?";
      }
    });
  });
  // After dragging, the browser also reports a click. We catch it before it opens anything.
  handle.addEventListener("click", e => { if (dragged) e.stopPropagation(); }, true);
}

function isOver(node: Element, e: PointerEvent) {
  const box = node.getBoundingClientRect();
  return e.clientX > box.left && e.clientX < box.right && e.clientY > box.top && e.clientY < box.bottom;
}

/** While you drag something, the trash can grows. It lights up when you are above it. */
function showTrashTarget(visible: boolean, e?: PointerEvent) {
  trashButton.classList.toggle("waiting", visible);
  trashButton.classList.toggle("over", visible && isOver(trashButton, e!));
}

/** Jobs and documents stay where they are, a copy follows the mouse. */
export function startCarrying(node: HTMLElement, trash: () => Promise<unknown>) {
  const box = node.getBoundingClientRect();
  let copy: HTMLElement | null = null;
  return {
    move(_dx: number, _dy: number, e: PointerEvent) {
      if (!copy) {
        copy = node.cloneNode(true) as HTMLElement;
        copy.classList.add("carried");
        copy.style.width = `${node.offsetWidth}px`;
        const host = details.contains(node) ? details : document.body;    // where its styles apply
        host.append(copy);
      }
      // Inside the board, positions count in its units and not in those of the window
      const { x, y, zoom } = world.contains(copy) ? view : { x: 0, y: 0, zoom: 1 };
      const scale = Math.min(box.width, 220) / node.offsetWidth / zoom;
      copy.style.transform = `translate(${(e.clientX - x) / zoom}px, ${(e.clientY - y) / zoom}px) scale(${scale}) translate(-50%, -50%)`;
    },
    undo() { copy?.remove(); },
    trash,
  };
}

/** A job can also be dropped onto another card. */
export function startCarryingJob(job: Job): Drag {
  const carrying = startCarrying(job.button, () => trashJob(job));
  let target: Card | undefined;
  return {
    ...carrying,
    move(dx, dy, e) {
      carrying.move(dx, dy, e);
      const above = document.elementFromPoint(e.clientX, e.clientY)?.closest(".card");    // what you see on top counts
      target?.button.classList.remove("drop");
      target = cards.find(c => c.button === above && c.id !== job.card_id);
      target?.button.classList.add("drop");
    },
    undo() {
      carrying.undo();
      target?.button.classList.remove("drop");
    },
    drop: async () => { if (target) await moveJob(job, target); },
  };
}
