/* Everything with a data-tip gets a tooltip, after a short moment or right away when you get there with the keyboard. */

const tip = document.getElementById("tip");
let tipTimer;

export function hideTip() {
  clearTimeout(tipTimer);
  tip.hidden = true;
}

function showTip(node) {
  if (!node.isConnected) return;
  const box = node.getBoundingClientRect();
  tip.textContent = node.dataset.tip;
  tip.hidden = false;
  const below = box.bottom + 8 + tip.offsetHeight < innerHeight;
  const left = Math.min(box.left + box.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8);
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${below ? box.bottom + 8 : box.top - 8 - tip.offsetHeight}px`;
}

addEventListener("pointerover", e => {
  hideTip();
  const node = e.target.closest?.("[data-tip]");
  if (node && e.buttons === 0 && e.pointerType === "mouse") tipTimer = setTimeout(() => showTip(node), 450);
});
addEventListener("focusin", e => {
  hideTip();
  if (e.target.matches("[data-tip]:focus-visible")) showTip(e.target);
});
for (const type of ["pointerdown", "wheel", "focusout", "blur"]) addEventListener(type, hideTip, { capture: true, passive: true });
