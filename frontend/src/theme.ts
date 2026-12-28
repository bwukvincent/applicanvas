/* Light and dark. */

import { byId } from "./elements.js";
import { hideTip } from "./tooltips.js";

const themeButton = byId("theme");

function setTheme(theme: string) {
  document.documentElement.dataset.theme = theme;    // style.css has one block of colors for each value
  const other = theme === "dark" ? ["sun", "Light mode"] : ["moon-stars", "Dark mode"];    // shows what a click does
  themeButton.querySelector("use")!.setAttribute("href", `icons.svg#${other[0]}`);
  themeButton.dataset.tip = other[1];
  themeButton.setAttribute("aria-label", other[1]);
}

themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(theme);
  hideTip();
  localStorage.setItem("theme", theme);    // stays in this browser, it is a matter of taste and not application data
});
// Until you choose, follow the setting of the computer
setTheme(localStorage.getItem("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
