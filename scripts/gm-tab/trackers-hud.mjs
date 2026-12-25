import { getSetting } from "./registry.mjs";
import { h, icon } from "./dom.mjs";
import { FEATURE, getItems, inScene } from "./trackers-model.mjs";
import { renderBody } from "./trackers-view.mjs";

const STORE = "gm-tab.hud";
let el = null;
let body = null;

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch (_) { return {}; } };
const save = (o) => { try { localStorage.setItem(STORE, JSON.stringify({ ...load(), ...o })); } catch (_) { /* storage unavailable */ } };

function place() {
  const { x, y } = load();
  const left = Math.min(Math.max(0, x ?? 120), Math.max(0, window.innerWidth - 80));
  const top = Math.min(Math.max(0, y ?? 80), Math.max(0, window.innerHeight - 40));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function build() {
  const toggle = h("button", { type: "button", class: "gm-tab-hud-toggle", "aria-label": game.i18n.localize("GMTAB.Trackers.Hud.Collapse"), "data-tooltip": game.i18n.localize("GMTAB.Trackers.Hud.Collapse") }, icon("fa-solid fa-chevron-up"));
  const head = h("header", { class: "gm-tab-hud-head" }, h("span", {}, icon("fa-solid fa-hourglass-half"), ` ${game.i18n.localize("GMTAB.Trackers.Hud.Title")}`), toggle);
  body = h("div", { class: "gm-tab-hud-body" });
  el = h("div", { id: "gm-tab-hud", class: "gm-tab-hud" }, head, body);

  const applyCollapsed = () => {
    const c = !!load().collapsed;
    el.classList.toggle("collapsed", c);
  };
  toggle.addEventListener("click", () => { save({ collapsed: !load().collapsed }); applyCollapsed(); });
  applyCollapsed();

  // Dragging by the header
  head.addEventListener("pointerdown", (ev) => {
    if (ev.target.closest("button")) return;
    const startX = ev.clientX, startY = ev.clientY;
    const rect = el.getBoundingClientRect();
    head.setPointerCapture(ev.pointerId);
    const move = (e) => {
      el.style.left = `${Math.max(0, rect.left + e.clientX - startX)}px`;
      el.style.top = `${Math.max(0, rect.top + e.clientY - startY)}px`;
    };
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      save({ x: parseInt(el.style.left, 10), y: parseInt(el.style.top, 10) });
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
  });

  document.body.append(el);
  place();
}

/** Draw (or remove) the player-facing panel from the trackers marked visible for the current scene. */
export function refreshHud() {
  try {
    const enabled = getSetting(FEATURE, "playerDisplay") && (!game.user.isGM || getSetting(FEATURE, "gmPreview"));
    const items = enabled ? getItems().filter((t) => t.visible && inScene(t)) : [];
    if (!items.length) { el?.remove(); el = body = null; return; }
    if (!el || !el.isConnected) build();
    body.replaceChildren(...items.map((t) => h("div", { class: "gm-tab-hud-item" }, h("strong", {}, t.name), renderBody(t))));
  } catch (err) {
    console.error("gm-tab | player display failed", err);
  }
}
