import { MODULE_ID, TAB_ID, GROUP } from "./constants.mjs";
import { getFeatures, isFeatureEnabled, loc } from "./registry.mjs";
import { h, icon } from "./dom.mjs";
import { state } from "./state.mjs";

/** Info about Foundry's own sidebar tabs, scanned from the tab buttons. */
export const nativeInfo = new Map();

const containers = new Map(); // subtab id -> { el, sig, dirty, rendering, again, featureId }
const bundled = new Map();    // native tab id -> { section, parent, next }
let section = null;
let nav = null;
let body = null;
let observer = null;
let timer = null;
let current = null;

const api = () => state.api;
const isOpen = () => !!section?.classList.contains("active");

/* ------------------------------------------------------------------ */
/* Foundry tab discovery                                               */
/* ------------------------------------------------------------------ */

export function scanNative() {
  const tabs = document.querySelector("#sidebar-tabs");
  if (!tabs) return;
  for (const btn of tabs.querySelectorAll("[data-tab]")) {
    const id = btn.dataset.tab;
    if (!id || id === TAB_ID) continue;
    const faClasses = [...btn.classList].filter((c) => c.startsWith("fa-")).join(" ");
    const raw = btn.dataset.tooltip || btn.getAttribute("aria-label") || id;
    nativeInfo.set(id, {
      id,
      icon: faClasses || btn.querySelector("i")?.className || "fa-solid fa-folder",
      label: game.i18n.localize(raw)
    });
  }
}

const tabLi = (tab) => {
  const btn = document.querySelector(`#sidebar-tabs [data-tab="${CSS.escape(tab)}"]`);
  return btn?.closest("li") ?? btn;
};

/* ------------------------------------------------------------------ */
/* Entries (ordered subtabs)                                           */
/* ------------------------------------------------------------------ */

function featureSubtabs(f) {
  try {
    if (typeof f.subtabs === "function") {
      return (f.subtabs() ?? []).map((st) => ({
        ...st,
        id: `${f.id}:${st.id}`,
        featureId: f.id,
        label: loc(st.label ?? f.label) || st.label,
        icon: st.icon ?? f.icon,
        render: st.render ?? f.render,
        onShow: st.onShow ?? f.onShow
      }));
    }
    if (typeof f.render === "function") {
      return [{ id: f.id, featureId: f.id, label: loc(f.label), icon: f.icon, render: f.render, onShow: f.onShow, sig: f.sig }];
    }
  } catch (err) {
    console.error(`${MODULE_ID} | subtabs() of "${f.id}" failed`, err);
  }
  return [];
}

export function collectEntries() {
  scanNative();
  const list = [];
  for (const f of getFeatures()) {
    if (!isFeatureEnabled(f.id)) continue;
    for (const st of featureSubtabs(f)) list.push({ kind: "feature", featureLabel: loc(f.label), ...st });
  }
  for (const tab of game.settings.get(MODULE_ID, "bundled")) {
    const info = nativeInfo.get(tab);
    if (info) list.push({ kind: "native", id: `native:${tab}`, tab, label: info.label, icon: info.icon });
  }
  const order = game.settings.get(MODULE_ID, "order");
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
  return list
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (rank(a.e.id) - rank(b.e.id)) || (a.i - b.i))
    .map((x) => x.e);
}

/* ------------------------------------------------------------------ */
/* Injection                                                           */
/* ------------------------------------------------------------------ */

function ensureButton() {
  const tabs = document.querySelector("#sidebar-tabs");
  if (!tabs) return null;
  const sample = tabs.querySelector("button[data-tab], a[data-tab]");
  const menu = sample?.closest("menu, ul") ?? tabs;
  let btn = tabs.querySelector(`[data-tab="${TAB_ID}"]`);
  let li = btn?.closest("li");
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    const base = sample ? [...sample.classList].filter((c) => !c.startsWith("fa-") && c !== "active").join(" ") : "ui-control plain icon";
    btn.className = `${base} fa-solid fa-user-shield`;
    btn.dataset.action = "tab";
    btn.dataset.group = GROUP;
    btn.dataset.tab = TAB_ID;
    btn.dataset.tooltip = loc("GMTAB.Title");
    if (sample?.dataset.tooltipDirection) btn.dataset.tooltipDirection = sample.dataset.tooltipDirection;
    btn.setAttribute("aria-label", loc("GMTAB.Title"));
    li = document.createElement("li");
    if (sample?.closest("li")?.className) li.className = sample.closest("li").className.replace(/\bactive\b/, "").trim();
    li.append(btn);
  }
  placeButton(li, menu);
  return btn;
}

function placeButton(li, menu) {
  const after = game.settings.get(MODULE_ID, "placeAfter");
  const others = [...menu.children].filter((c) => c !== li);
  const withTab = others.filter((c) => c.querySelector?.("[data-tab]") || c.dataset?.tab);
  let ref = null;
  if (after === "__start__") { (withTab[0] ?? null) ? withTab[0].before(li) : menu.prepend(li); return; }
  if (after && after !== "__end__") ref = withTab.find((c) => (c.querySelector?.(`[data-tab="${CSS.escape(after)}"]`)) || c.dataset?.tab === after);
  if (!ref) ref = withTab[withTab.length - 1];
  if (ref) ref.after(li); else menu.append(li);
}

function ensureSection() {
  const sidebar = document.querySelector("#sidebar");
  if (!sidebar) return null;
  const sample = sidebar.querySelector(":is(.tab,.sidebar-tab)[data-tab]:not([data-tab='" + TAB_ID + "'])");
  const host = sample?.parentElement ?? sidebar;
  let sec = sidebar.querySelector(`section#gm-tab, section.gm-tab-sidebar`);
  if (!sec) {
    sec = document.createElement("section");
    sec.id = "gm-tab";
    sec.className = "tab sidebar-tab gm-tab-sidebar flexcol";
    sec.dataset.tab = TAB_ID;
    sec.dataset.group = GROUP;
    host.append(sec);
  }
  if (section !== sec) {
    section = sec;
    nav = body = null;
    observer?.disconnect();
    observer = new MutationObserver(() => { if (isOpen()) show(current); });
    observer.observe(section, { attributes: true, attributeFilter: ["class"] });
  }
  if (!section.querySelector(".gm-tab-body")) buildPanel();
  nav = section.querySelector(".gm-tab-subnav");
  body = section.querySelector(".gm-tab-body");
  return section;
}

function buildPanel() {
  section.replaceChildren(
    h("header", { class: "gm-tab-header" },
      h("h3", {}, icon("fa-solid fa-user-shield"), " ", loc("GMTAB.Title")),
      h("button", {
        type: "button", class: "gm-tab-config-btn", "data-tooltip": loc("GMTAB.Config.Open"),
        "aria-label": loc("GMTAB.Config.Open"), onclick: () => api()?.openConfig()
      }, icon("fa-solid fa-gear"))
    ),
    h("nav", { class: "gm-tab-subnav" }),
    h("div", { class: "gm-tab-body" })
  );
}

/* ------------------------------------------------------------------ */
/* Bundling native tabs                                                */
/* ------------------------------------------------------------------ */

function bundle(tab) {
  tabLi(tab)?.classList.add("gm-tab-hidden");
  let rec = bundled.get(tab);
  const live = document.querySelector(`#sidebar :is(.tab,.sidebar-tab)[data-tab="${CSS.escape(tab)}"][data-group="${GROUP}"]`);
  if (live) {
    rec = { section: live, parent: live.parentElement, next: live.nextElementSibling };
    live.dataset.group = "gm-tab-sub";
    live.classList.add("gm-tab-native");
    live.classList.remove("active");
    body.append(live);
    bundled.set(tab, rec);
  } else if (rec && rec.section.parentElement !== body) {
    body.append(rec.section);
  }
}

function unbundle(tab) {
  tabLi(tab)?.classList.remove("gm-tab-hidden");
  const rec = bundled.get(tab);
  if (!rec) return;
  const { section: sec, parent, next } = rec;
  sec.dataset.group = GROUP;
  sec.classList.remove("gm-tab-native", "active");
  if (parent?.isConnected) {
    if (next?.parentElement === parent) parent.insertBefore(sec, next); else parent.append(sec);
  }
  bundled.delete(tab);
}

function syncBundling() {
  const want = new Set(game.settings.get(MODULE_ID, "bundled").filter((t) => nativeInfo.has(t)));
  for (const tab of [...bundled.keys()]) if (!want.has(tab)) unbundle(tab);
  // Tabs removed from the setting while their buttons were hidden also need their buttons back.
  document.querySelectorAll("#sidebar-tabs .gm-tab-hidden").forEach((li) => {
    const t = li.matches("[data-tab]") ? li.dataset.tab : li.querySelector("[data-tab]")?.dataset.tab;
    if (t && !want.has(t)) li.classList.remove("gm-tab-hidden");
  });
  for (const tab of want) bundle(tab);
}

function patchSidebar() {
  const sb = ui.sidebar;
  if (!sb || sb.__gmTabPatched || typeof sb.changeTab !== "function") return;
  const orig = sb.changeTab.bind(sb);
  sb.changeTab = (tab, group, options) => {
    if ((group ?? GROUP) === GROUP && bundled.has(tab)) {
      const result = orig(TAB_ID, GROUP, options);
      current = `native:${tab}`;
      show(current);
      return result;
    }
    return orig(tab, group, options);
  };
  sb.__gmTabPatched = true;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function renderNav(entries) {
  nav.replaceChildren();
  if (!entries.length) {
    nav.append(h("p", { class: "gm-tab-empty" }, loc("GMTAB.Empty")));
    return;
  }
  for (const e of entries) {
    nav.append(h("button", {
      type: "button", class: "gm-tab-subbtn", dataset: { id: e.id }, "data-tooltip": e.label,
      "data-tooltip-direction": "DOWN", "aria-label": e.label,
      onclick: () => { game.settings.set(MODULE_ID, "lastSubtab", e.id); show(e.id); }
    }, icon(e.icon ?? "fa-solid fa-circle")));
  }
}

async function ensurePane(entry) {
  let c = containers.get(entry.id);
  const sig = entry.sig ?? "";
  if (!c) {
    const el = h("div", { class: "gm-tab-pane", dataset: { pane: entry.id } });
    c = { el, sig, dirty: true, featureId: entry.featureId };
    containers.set(entry.id, c);
  } else if (c.sig !== sig) {
    c.sig = sig;
    c.dirty = true;
  }
  c.featureId = entry.featureId;
  if (c.el.parentElement !== body) body.append(c.el);
  c.el.classList.add("active");
  if (c.dirty) await renderPane(entry, c);
  else {
    try { await entry.onShow?.(c.el, paneContext(entry, c)); } catch (err) { console.error(err); }
  }
}

const paneContext = (entry, c) => ({ api: api(), featureId: entry.featureId, subtabId: entry.id, tab: entry, container: c.el });

async function renderPane(entry, c) {
  if (c.rendering) { c.again = true; return; }
  c.rendering = true;
  c.dirty = false;
  const top = c.el.scrollTop;
  try {
    c.el.replaceChildren();
    await entry.render?.(c.el, paneContext(entry, c));
    c.el.scrollTop = top;
  } catch (err) {
    console.error(`${MODULE_ID} | render of "${entry.id}" failed`, err);
    c.el.replaceChildren(h("p", { class: "gm-tab-empty gm-tab-error" }, loc("GMTAB.RenderError")));
  } finally {
    c.rendering = false;
  }
  if (c.again) { c.again = false; await renderPane(entry, c); }
}

export async function show(id) {
  if (!section || !body) return;
  const entries = collectEntries();
  const entry = entries.find((e) => e.id === id) ?? entries.find((e) => e.id === game.settings.get(MODULE_ID, "lastSubtab")) ?? entries[0] ?? null;
  current = entry?.id ?? null;
  nav?.querySelectorAll(".gm-tab-subbtn").forEach((b) => b.classList.toggle("active", b.dataset.id === current));
  for (const [cid, c] of containers) c.el.classList.toggle("active", cid === current);
  for (const [tab, rec] of bundled) rec.section.classList.toggle("active", !!entry && entry.kind === "native" && entry.tab === tab && isOpen());
  if (entry?.kind === "feature" && isOpen()) await ensurePane(entry);
}

/* ------------------------------------------------------------------ */
/* Public                                                              */
/* ------------------------------------------------------------------ */

export function apply() {
  if (!state.active || !game.ready || !game.user?.isGM) return;
  if (!document.querySelector("#sidebar-tabs")) return;
  try {
    scanNative();
    if (!ensureSection()) return;
    ensureButton();
    patchSidebar();
    syncBundling();
    const entries = collectEntries();
    const ids = new Set(entries.map((e) => e.id));
    for (const [id, c] of containers) if (!ids.has(id)) { c.el.remove(); containers.delete(id); }
    renderNav(entries);
    show(current ?? game.settings.get(MODULE_ID, "lastSubtab"));
  } catch (err) {
    console.error(`${MODULE_ID} | layout failed`, err);
  }
}

export function scheduleApply() {
  clearTimeout(timer);
  timer = setTimeout(apply, 30);
}

/** Mark a subtab dirty; re-render now if it is the visible one. */
export function invalidate(id) {
  const c = containers.get(id);
  if (!c) return;
  c.dirty = true;
  if (isOpen() && current === id) show(id);
}

export const refresh = invalidate;

export function onFeatureChanged(featureId) {
  for (const [id, c] of containers) if (c.featureId === featureId) c.dirty = true;
  scheduleApply();
}

/** Open the GM tab, optionally on a given subtab. */
export function open(subtabId) {
  try { ui.sidebar?.changeTab(TAB_ID, GROUP); } catch (err) { console.warn(err); }
  if (subtabId) { game.settings.set(MODULE_ID, "lastSubtab", subtabId); show(subtabId); }
}
