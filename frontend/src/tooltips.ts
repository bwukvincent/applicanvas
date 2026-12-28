/* Everything with a data-tip gets a tooltip, after a short moment or right away when you get there with the keyboard. */

import { byId } from "./elements.js";

const tip = byId("tip");
let tipTimer: number | undefined;

export function hideTip() {
  clearTimeout(tipTimer);
  tip.hidden = true;
}

function showTip(node: HTMLElement) {
  if (!node.isConnected) return;
  const box = node.getBoundingClientRect();
  tip.textContent = node.dataset.tip!;
  tip.hidden = false;
  const below = box.bottom + 8 + tip.offsetHeight < innerHeight;
  const left = Math.min(box.left + box.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8);
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${below ? box.bottom + 8 : box.top - 8 - tip.offsetHeight}px`;
}

addEventListener("pointerover", e => {
  hideTip();
  const node = (e.target as Element).closest?.<HTMLElement>("[data-tip]");
  if (node && e.buttons === 0 && e.pointerType === "mouse") tipTimer = setTimeout(() => showTip(node), 450);
});
addEventListener("focusin", e => {
  hideTip();
  const node = e.target as HTMLElement;
  if (node.matches("[data-tip]:focus-visible")) showTip(node);
});
for (const type of ["pointerdown", "wheel", "focusout", "blur"]) addEventListener(type, hideTip, { capture: true, passive: true });
