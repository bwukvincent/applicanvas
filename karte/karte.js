const STATUS = {
  idee: "Idee", bereit: "Bereit zum Abschicken", raus: "Abgeschickt", gespraech: "Gespräch",
  zusage: "Zusage", absage: "Absage", ruht: "Ruht",
};
const ART = { anschreiben: "Anschreiben", lebenslauf: "Lebenslauf", nachweis: "Nachweis" };

const karte = document.getElementById("karte");
const welt = document.getElementById("welt");
const linien = document.getElementById("linien");
const details = document.getElementById("details");
const meldung = document.getElementById("meldung");

let firmen = [];
let stellen = [];
let sicht = { x: 0, y: 0, zoom: 1 };    // welcher Ausschnitt der Karte zu sehen ist

/* ---------- Mit dem Server sprechen ---------- */

async function frage(adresse, methode = "GET", daten) {
  const antwort = await fetch(adresse, {
    method: methode,
    headers: daten ? { "Content-Type": "application/json" } : {},
    body: daten ? JSON.stringify(daten) : undefined,
  });
  if (!antwort.ok) throw new Error(`${methode} ${adresse}: ${antwort.status}`);
  return antwort.status === 204 ? null : antwort.json();
}

async function lade() {
  [firmen, stellen] = await Promise.all([frage("/api/firmen"), frage("/api/stellen")]);
  baue();
  platziere();
}

/* ---------- Anordnen: gespeicherter Platz, sonst berechnet ---------- */

function ordne() {
  const gruppen = firmen.map(firma => ({ firma, eigene: stellen.filter(s => s.firma_id === firma.id) }));
  // Jede Stelle bekommt einen Platz auf dem äußeren Kreis, eine Firma ohne Stelle ebenfalls einen.
  const plaetze = gruppen.reduce((summe, g) => summe + Math.max(1, g.eigene.length), 0);
  const aussen = Math.max(580, plaetze * 290 / (2 * Math.PI));    // so groß, dass sich nichts überdeckt
  const innen = Math.max(310, aussen * 0.5);
  const punkt = (nummer, radius) => {
    const winkel = 2 * Math.PI * nummer / plaetze - Math.PI / 2;
    return { x: radius * Math.cos(winkel), y: radius * Math.sin(winkel) };
  };

  let nummer = 0;
  for (const { firma, eigene } of gruppen) {
    const anzahl = Math.max(1, eigene.length);
    const berechnet = punkt(nummer + (anzahl - 1) / 2, innen);    // mittig vor ihren Stellen
    firma.platz = firma.x == null ? berechnet : { x: firma.x, y: firma.y };
    eigene.forEach((stelle, i) => {
      const ziel = punkt(nummer + i, aussen);
      // Nicht verschobene Stellen wandern mit, wenn du ihre Firma verschiebst.
      stelle.platz = stelle.x == null
        ? { x: firma.platz.x + ziel.x - berechnet.x, y: firma.platz.y + ziel.y - berechnet.y }
        : { x: stelle.x, y: stelle.y };
    });
    nummer += anzahl;
  }
}

/* ---------- Zeichnen ---------- */

function element(tag, klasse, text) {
  const neu = document.createElement(tag);
  neu.className = klasse;
  neu.textContent = text;    // textContent statt innerHTML: Text bleibt Text und wird nie zu Code
  return neu;
}

/** Legt für jede Firma und Stelle einmal Knopf und Linie an. */
function baue() {
  welt.querySelectorAll(".knoten").forEach(k => k.remove());
  linien.replaceChildren();
  welt.append(element("div", "knoten mitte", "Praxis\u00ADsemester"));
  for (const eintrag of [...firmen, ...stellen]) {
    const istFirma = firmen.includes(eintrag);
    eintrag.linie = document.createElementNS("http://www.w3.org/2000/svg", "path");
    linien.append(eintrag.linie);
    if (istFirma) {
      eintrag.knopf = element("button", "knoten firma", eintrag.name);
    } else {
      eintrag.knopf = element("button", `knoten stelle ${eintrag.status}`, "");
      eintrag.knopf.append(element("b", "", eintrag.titel), element("span", "", kurzstand(eintrag)));
    }
    eintrag.adresse = `/api/${istFirma ? "firmen" : "stellen"}/${eintrag.id}/position`;
    machVerschiebbar(eintrag);
    eintrag.knopf.addEventListener("click", () => zeigeDetails(eintrag));
    welt.append(eintrag.knopf);
  }
}

/** Setzt alles an seinen Ort. Läuft bei jeder Mausbewegung, legt deshalb nichts neu an. */
function platziere() {
  ordne();
  const verbinde = (linie, a, b) => linie.setAttribute("d", `M${a.x} ${a.y}L${b.x} ${b.y}`);
  for (const eintrag of [...firmen, ...stellen]) {
    eintrag.knopf.style.left = `${eintrag.platz.x}px`;
    eintrag.knopf.style.top = `${eintrag.platz.y}px`;
  }
  firmen.forEach(f => verbinde(f.linie, { x: 0, y: 0 }, f.platz));
  stellen.forEach(s => verbinde(s.linie, firmen.find(f => f.id === s.firma_id).platz, s.platz));
}

/* ---------- Karten verschieben ---------- */

function machVerschiebbar(eintrag) {
  const knopf = eintrag.knopf;
  let start = null;
  let gezogen = false;

  knopf.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.stopPropagation();    // sonst würde sich die ganze Karte mitbewegen
    knopf.setPointerCapture(e.pointerId);
    start = { mausX: e.clientX, mausY: e.clientY, platz: eintrag.platz, x: eintrag.x, y: eintrag.y };
    gezogen = false;
  });
  knopf.addEventListener("pointermove", e => {
    if (!start) return;
    const dx = e.clientX - start.mausX, dy = e.clientY - start.mausY;
    if (!gezogen && Math.hypot(dx, dy) < 6) return;    // kleines Zittern ist noch ein Klick
    gezogen = true;
    eintrag.x = start.platz.x + dx / sicht.zoom;
    eintrag.y = start.platz.y + dy / sicht.zoom;
    platziere();
  });
  knopf.addEventListener("pointerup", async () => {
    const vorher = start;
    start = null;
    if (!vorher || !gezogen) return;
    try {
      await frage(eintrag.adresse, "PUT", { x: eintrag.x, y: eintrag.y });
      meldung.textContent = "";
    } catch {
      eintrag.x = vorher.x;    // nicht gespeichert, also auch nicht so tun
      eintrag.y = vorher.y;
      platziere();
      meldung.textContent = "Der Platz wurde nicht gespeichert. Läuft der Server noch?";
    }
  });
  knopf.addEventListener("pointercancel", () => {
    if (start && gezogen) { eintrag.x = start.x; eintrag.y = start.y; platziere(); }
    start = null;
  });
  // Nach dem Ziehen meldet der Browser auch einen Klick. Den fangen wir hier ab.
  knopf.addEventListener("click", e => { if (gezogen) { e.stopImmediatePropagation(); gezogen = false; } });
}

/* ---------- Ausschnitt verschieben und zoomen ---------- */

function zeigeSicht() {
  welt.style.transform = `translate(${sicht.x}px, ${sicht.y}px) scale(${sicht.zoom})`;
}

function zoome(faktor, mausX, mausY) {
  const zoom = Math.min(2, Math.max(0.15, sicht.zoom * faktor));
  const f = zoom / sicht.zoom;    // der Punkt unter der Maus soll stehen bleiben
  sicht = { x: mausX - (mausX - sicht.x) * f, y: mausY - (mausY - sicht.y) * f, zoom };
  zeigeSicht();
}

function allesZeigen() {
  const orte = [{ x: 0, y: 0 }, ...firmen.map(f => f.platz), ...stellen.map(s => s.platz)];
  const xs = orte.map(o => o.x), ys = orte.map(o => o.y);
  const links = Math.min(...xs) - 160, rechts = Math.max(...xs) + 160;
  const oben = Math.min(...ys) - 90, unten = Math.max(...ys) + 90;
  const kopf = 70;    // Platz für die Überschrift
  const zoom = Math.min(1.2, innerWidth / (rechts - links), (innerHeight - kopf) / (unten - oben));
  sicht = {
    x: innerWidth / 2 - (links + rechts) / 2 * zoom,
    y: kopf + (innerHeight - kopf) / 2 - (oben + unten) / 2 * zoom,
    zoom,
  };
  zeigeSicht();
}

karte.addEventListener("pointerdown", e => { if (e.button === 0) karte.setPointerCapture(e.pointerId); });
karte.addEventListener("pointermove", e => {
  if (!karte.hasPointerCapture(e.pointerId)) return;
  sicht.x += e.movementX;
  sicht.y += e.movementY;
  zeigeSicht();
});
karte.addEventListener("wheel", e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoome(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);    // zwei Finger spreizen
  else { sicht.x -= e.deltaX; sicht.y -= e.deltaY; zeigeSicht(); }
}, { passive: false });

/* ---------- Details ---------- */

const datum = text => new Date(`${text}T00:00`).toLocaleDateString("de-DE");

function kurzstand(stelle) {
  if (stelle.status !== "raus") return STATUS[stelle.status];
  const tage = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(`${stelle.seit}T00:00`)) / 86_400_000);
  return tage < 1 ? "Heute abgeschickt" : `Abgeschickt vor ${tage} ${tage === 1 ? "Tag" : "Tagen"}`;
}

function statusAuswahl(stelle) {
  const feld = element("label", "feld", "Status");
  const auswahl = document.createElement("select");
  for (const [wert, text] of Object.entries(STATUS)) auswahl.add(new Option(text, wert, false, wert === stelle.status));
  auswahl.addEventListener("change", async () => {
    auswahl.disabled = true;    // kein zweiter Wechsel, solange der erste läuft
    try {
      await frage(`/api/stellen/${stelle.id}/statuswechsel`, "POST", { status: auswahl.value });
      await lade();
      meldung.textContent = "";
      zeigeDetails(stellen.find(s => s.id === stelle.id));
      details.querySelector("select").focus();
    } catch {
      auswahl.value = stelle.status;
      auswahl.disabled = false;
      meldung.textContent = "Der Status wurde nicht gespeichert. Läuft der Server noch?";
    }
  });
  feld.append(auswahl);
  return feld;
}

function schliesseDetails() {
  details.hidden = true;
  welt.querySelector(".gewaehlt")?.classList.remove("gewaehlt");
}

function zeigeDetails(eintrag) {
  schliesseDetails();
  eintrag.knopf.classList.add("gewaehlt");
  const zu = element("button", "zu", "Schließen");
  zu.addEventListener("click", schliesseDetails);
  details.replaceChildren(zu);

  if (firmen.includes(eintrag)) {
    details.append(element("h2", "", eintrag.name), element("p", "", eintrag.info ?? ""));
  } else {
    const beginn = eintrag.beginn ? datum(eintrag.beginn) : "offen";
    details.append(
      element("h2", "", eintrag.titel),
      element("p", "", `${eintrag.firma}, ${eintrag.ort ?? "Ort offen"}`),
      element("p", "", `Beginn: ${beginn}`),
      statusAuswahl(eintrag),
    );
    for (const dokument of eintrag.dokumente) {
      const link = element("a", "", `${ART[dokument.art]} öffnen`);
      link.href = `/dokumente/${dokument.id}`;
      link.target = "_blank";
      details.append(link);
    }
    const verlauf = element("ul", "", "");
    for (const w of eintrag.verlauf) verlauf.append(element("li", "", `${datum(w.seit)}: ${STATUS[w.status]}`));
    details.append(element("h3", "", "Verlauf"), verlauf);
  }
  details.hidden = false;
}

/* ---------- Start ---------- */

document.getElementById("alles").addEventListener("click", allesZeigen);
document.getElementById("ordnen").addEventListener("click", async () => {
  if (!confirm("Alle selbst gewählten Plätze vergessen und neu anordnen?")) return;
  try {
    await frage("/api/positionen", "DELETE");
    schliesseDetails();
    await lade();
    allesZeigen();
  } catch {
    meldung.textContent = "Das hat nicht geklappt. Läuft der Server noch?";
  }
});
addEventListener("keydown", e => { if (e.key === "Escape") schliesseDetails(); });

lade().then(allesZeigen).catch(() => { meldung.textContent = "Die Daten konnten nicht geladen werden."; });
