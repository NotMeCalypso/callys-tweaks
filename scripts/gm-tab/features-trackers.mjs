import { loc, getSetting } from "./registry.mjs";
import { h, icon } from "./dom.mjs";
import {
  FEATURE, TYPES, RANKS, DEFAULT_COLORS, getItems, patchItem, addItem, removeItem, moveItem, defaults, dieAfter,
  rollUsage, rollPool, rollProgress, announceTug, postChat, chatCard, esc, num, perMark, inScene, triggersToText, parseTriggers
} from "./trackers-model.mjs";
import { renderBody } from "./trackers-view.mjs";
import { state } from "./state.mjs";
import { refreshHud } from "./trackers-hud.mjs";

// Draw the tracker visual into posted chat cards (every client with this module active).
Hooks.on("renderChatMessageHTML", (message, html) => {
  if (!state.active) return;
  const snapshot = message.flags?.["callys-tweaks"]?.tracker ?? message.flags?.["gm-tab"]?.tracker;
  const slot = snapshot && html.querySelector?.(".gm-tab-chat-slot");
  if (slot) slot.replaceChildren(renderBody(snapshot));
});

const DialogV2 = () => foundry.applications.api.DialogV2;
const FILTER_KEY = "gm-tab.trackers.filter";
const getFilter = () => { try { return localStorage.getItem(FILTER_KEY) === "scene" ? "scene" : "all"; } catch (_) { return "all"; } };
const setFilter = (v) => { try { localStorage.setItem(FILTER_KEY, v); } catch (_) { /* ignore */ } };

/* ------------------------------ controls ------------------------------ */

function controls(t) {
  const row = h("div", { class: "gm-tab-tr-controls" });
  const b = (ic, tip, fn, text) => row.append(h("button", { type: "button", "data-tooltip": tip, "aria-label": tip, onclick: fn }, icon(ic), text ? ` ${text}` : ""));
  const set = (patch) => patchItem(t.id, patch);
  const reset = (patch) => b("fa-solid fa-rotate-left", loc("GMTAB.Trackers.Reset"), () => set(patch));

  switch (t.type) {
    case "clock":
      b("fa-solid fa-minus", loc("GMTAB.Trackers.Minus"), () => set({ filled: t.filled - 1 }));
      b("fa-solid fa-plus", loc("GMTAB.Trackers.Plus"), () => set({ filled: t.filled + 1 }));
      reset({ filled: 0 });
      break;
    case "counter":
      b("fa-solid fa-minus", loc("GMTAB.Trackers.Minus"), () => set({ value: t.value - t.step }));
      b("fa-solid fa-plus", loc("GMTAB.Trackers.Plus"), () => set({ value: t.value + t.step }));
      reset({ value: t.min });
      break;
    case "progress":
      b("fa-solid fa-flag-checkered", loc("GMTAB.Trackers.Progress.Mark"), () => set({ ticks: t.ticks + perMark(t) }), loc("GMTAB.Trackers.Progress.Mark"));
      b("fa-solid fa-eraser", loc("GMTAB.Trackers.Progress.Unmark"), () => set({ ticks: t.ticks - perMark(t) }));
      b("fa-solid fa-dice", loc("GMTAB.Trackers.Progress.RollTip"), () => rollProgress(t), loc("GMTAB.Trackers.Roll"));
      reset({ ticks: 0 });
      break;
    case "pool":
      if (t.mode === "usage") {
        b("fa-solid fa-dice", loc("GMTAB.Trackers.Roll"), async () => set(await rollUsage(t)), loc("GMTAB.Trackers.Roll"));
        b("fa-solid fa-angles-down", loc("GMTAB.Trackers.StepDown"), () => set({ die: dieAfter(t, "down") }));
        b("fa-solid fa-angles-up", loc("GMTAB.Trackers.StepUp"), () => set({ die: dieAfter(t, "up") }));
        reset({ die: t.startDie });
      } else if (t.mode === "pool") {
        b("fa-solid fa-dice", loc("GMTAB.Trackers.Roll"), async () => set(await rollPool(t)), loc("GMTAB.Trackers.Roll"));
        b("fa-solid fa-minus", loc("GMTAB.Trackers.Minus"), () => set({ count: t.count - 1 }));
        b("fa-solid fa-plus", loc("GMTAB.Trackers.Plus"), () => set({ count: t.count + 1 }));
        reset({ count: t.startCount });
      } else {
        b("fa-solid fa-backward-step", loc("GMTAB.Trackers.Back"), () => set({ esc: t.esc - t.escStep }));
        b("fa-solid fa-forward-step", loc("GMTAB.Trackers.Advance"), () => set({ esc: t.esc + t.escStep }), loc("GMTAB.Trackers.Advance"));
        reset({ esc: 0 });
      }
      break;
    case "tug": {
      const push = async (dir) => {
        const before = t.pos;
        const after = Math.max(-t.reach, Math.min(t.reach, before + dir * t.step));
        await set({ pos: after });
        if (after !== before && Math.abs(after) === t.reach) await announceTug(t, after > 0 ? "A" : "B");
      };
      b("fa-solid fa-angles-left", game.i18n.format("GMTAB.Trackers.Tug.Push", { side: t.sideA }), () => push(1), t.sideA);
      b("fa-solid fa-angles-right", game.i18n.format("GMTAB.Trackers.Tug.Push", { side: t.sideB }), () => push(-1), t.sideB);
      reset({ pos: 0 });
      break;
    }
  }
  return row;
}

/* ------------------------------ edit dialog ------------------------------ */

const field = (label, name, value, { type = "text", min, max, step, hint } = {}) =>
  `<div class="form-group"><label>${esc(loc(label))}</label><div class="form-fields"><input type="${type}" name="${name}" value="${esc(value)}"${min !== undefined ? ` min="${min}"` : ""}${max !== undefined ? ` max="${max}"` : ""}${step !== undefined ? ` step="${step}"` : ""}></div>${hint ? `<p class="hint">${esc(loc(hint))}</p>` : ""}</div>`;

const textarea = (label, name, value, hint) =>
  `<div class="form-group stacked"><label>${esc(loc(label))}</label><textarea name="${name}" rows="3">${esc(value)}</textarea>${hint ? `<p class="hint">${esc(loc(hint))}</p>` : ""}</div>`;

const select = (label, name, value, options, raw = false) =>
  `<div class="form-group"><label>${esc(loc(label))}</label><div class="form-fields"><select name="${name}">${Object.entries(options).map(([v, k]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(raw ? k : loc(k))}</option>`).join("")}</select></div></div>`;

const checkbox = (label, name, checked) =>
  `<div class="form-group"><label>${esc(loc(label))}</label><div class="form-fields"><input type="checkbox" name="${name}"${checked ? " checked" : ""}></div></div>`;

const colorField = (label, name, value, fallback, useDefaultName) =>
  `<div class="form-group"><label>${esc(loc(label))}</label><div class="form-fields"><input type="color" name="${name}" value="${value || fallback}"><label class="checkbox"><input type="checkbox" name="${useDefaultName}"${value ? "" : " checked"}> ${esc(loc("GMTAB.Trackers.F.DefaultColor"))}</label></div></div>`;

function dialogContent(t) {
  let html = field("GMTAB.Trackers.F.Name", "name", t.name) + field("GMTAB.Trackers.F.Notes", "notes", t.notes);
  switch (t.type) {
    case "clock":
      html += field("GMTAB.Trackers.F.Segments", "segments", t.segments, { type: "number", min: 2, max: 24 })
        + field("GMTAB.Trackers.F.Filled", "filled", t.filled, { type: "number", min: 0, max: 24 });
      break;
    case "counter":
      html += select("GMTAB.Trackers.F.Format", "format", t.format, {
        bar: "GMTAB.Trackers.Format.bar", ring: "GMTAB.Trackers.Format.ring", fraction: "GMTAB.Trackers.Format.fraction",
        pips: "GMTAB.Trackers.Format.pips", number: "GMTAB.Trackers.Format.number", countdown: "GMTAB.Trackers.Format.countdown"
      })
        + field("GMTAB.Trackers.F.Min", "min", t.min, { type: "number" })
        + field("GMTAB.Trackers.F.Max", "max", t.max, { type: "number" })
        + field("GMTAB.Trackers.F.Value", "value", t.value, { type: "number" })
        + field("GMTAB.Trackers.F.Step", "step", t.step, { type: "number", min: 1 });
      break;
    case "progress":
      html += select("GMTAB.Trackers.F.Rank", "rank", t.rank, {
        ...Object.fromEntries(Object.keys(RANKS).map((r) => [r, `GMTAB.Trackers.Rank.${r}`])), custom: "GMTAB.Trackers.Rank.custom"
      })
        + field("GMTAB.Trackers.F.PerMark", "perMark", t.perMark, { type: "number", min: 1, hint: "GMTAB.Trackers.F.PerMarkHint" })
        + field("GMTAB.Trackers.F.Ticks", "ticks", t.ticks, { type: "number", min: 0, max: 40, hint: "GMTAB.Trackers.F.TicksHint" });
      break;
    case "pool":
      html += select("GMTAB.Trackers.F.Mode", "mode", t.mode, {
        usage: "GMTAB.Trackers.Mode.usage", pool: "GMTAB.Trackers.Mode.pool", escalation: "GMTAB.Trackers.Mode.escalation"
      })
        + `<fieldset data-mode="usage"><legend>${esc(loc("GMTAB.Trackers.Mode.usageShort"))}</legend>`
        + field("GMTAB.Trackers.F.Chain", "chain", t.chain, { hint: "GMTAB.Trackers.F.ChainHint" })
        + field("GMTAB.Trackers.F.Die", "die", t.die, { type: "number", min: 0, hint: "GMTAB.Trackers.F.DieHint" })
        + field("GMTAB.Trackers.F.StartDie", "startDie", t.startDie, { type: "number", min: 2 })
        + `</fieldset>`
        + `<fieldset data-mode="pool"><legend>${esc(loc("GMTAB.Trackers.Mode.poolShort"))}</legend>`
        + field("GMTAB.Trackers.F.Size", "size", t.size, { type: "number", min: 2 })
        + field("GMTAB.Trackers.F.Count", "count", t.count, { type: "number", min: 0 })
        + field("GMTAB.Trackers.F.StartCount", "startCount", t.startCount, { type: "number", min: 0 })
        + field("GMTAB.Trackers.F.PoolMax", "max", t.max, { type: "number", min: 1 })
        + `</fieldset>`
        + `<fieldset data-mode="usage pool"><legend>${esc(loc("GMTAB.Trackers.F.Rule"))}</legend>`
        + select("GMTAB.Trackers.F.Direction", "direction", t.direction, { down: "GMTAB.Trackers.Dir.down", up: "GMTAB.Trackers.Dir.up" })
        + select("GMTAB.Trackers.F.On", "on", t.on, { lte: "GMTAB.Trackers.On.lte", gte: "GMTAB.Trackers.On.gte" })
        + field("GMTAB.Trackers.F.Threshold", "threshold", t.threshold, { type: "number", min: 1 })
        + `</fieldset>`
        + `<fieldset data-mode="escalation"><legend>${esc(loc("GMTAB.Trackers.Mode.escalation"))}</legend>`
        + field("GMTAB.Trackers.F.Esc", "esc", t.esc, { type: "number", min: 0 })
        + field("GMTAB.Trackers.F.EscCap", "escCap", t.escCap, { type: "number", min: 1 })
        + field("GMTAB.Trackers.F.EscStep", "escStep", t.escStep, { type: "number", min: 1 })
        + `</fieldset>`;
      break;
    case "tug":
      html += field("GMTAB.Trackers.F.SideA", "sideA", t.sideA) + field("GMTAB.Trackers.F.SideB", "sideB", t.sideB)
        + field("GMTAB.Trackers.F.Reach", "reach", t.reach, { type: "number", min: 1, max: 15, hint: "GMTAB.Trackers.F.ReachHint" })
        + field("GMTAB.Trackers.F.Pos", "pos", t.pos, { type: "number", hint: "GMTAB.Trackers.F.PosHint" })
        + field("GMTAB.Trackers.F.Step", "step", t.step, { type: "number", min: 1 })
        + colorField("GMTAB.Trackers.F.ColorB", "colorB", t.colorB, DEFAULT_COLORS.tugB, "defaultColorB");
      break;
  }
  html += colorField(t.type === "tug" ? "GMTAB.Trackers.F.ColorA" : "GMTAB.Trackers.F.Color", "color", t.color, DEFAULT_COLORS[t.type], "defaultColor");

  // Shared: player display, scene, triggers, link
  const scenes = { "": loc("GMTAB.Trackers.F.AllScenes"), ...Object.fromEntries([...game.scenes.contents].sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.id, s.name])) };
  const targets = { "": loc("GMTAB.Trackers.F.NoLink"), ...Object.fromEntries(getItems().filter((x) => x.id !== t.id && x.type !== "tug").map((x) => [x.id, x.name])) };
  html += `<fieldset><legend>${esc(loc("GMTAB.Trackers.F.Extras"))}</legend>`
    + checkbox("GMTAB.Trackers.F.Visible", "visible", t.visible)
    + select("GMTAB.Trackers.F.Scene", "scene", t.scene, scenes, true)
    + textarea("GMTAB.Trackers.F.Triggers", "triggers", triggersToText(t), "GMTAB.Trackers.F.TriggersHint")
    + select("GMTAB.Trackers.F.LinkTo", "linkTo", t.link?.to ?? "", targets, true)
    + select("GMTAB.Trackers.F.LinkOn", "linkOn", t.link?.on ?? "increase", {
      increase: "GMTAB.Trackers.LinkOn.increase", change: "GMTAB.Trackers.LinkOn.change", complete: "GMTAB.Trackers.LinkOn.complete"
    })
    + select("GMTAB.Trackers.F.LinkAction", "linkAction", t.link?.action ?? "advance", {
      advance: "GMTAB.Trackers.Link.advance", reset: "GMTAB.Trackers.Link.reset", complete: "GMTAB.Trackers.Link.complete"
    })
    + `<p class="hint">${esc(loc("GMTAB.Trackers.F.LinkHint"))}</p></fieldset>`;
  return `<div class="gm-tab-edit-form">${html}</div>`;
}

const NUMERIC = new Set(["segments", "filled", "min", "max", "value", "step", "die", "startDie", "size", "count", "startCount",
  "threshold", "esc", "escCap", "escStep", "reach", "pos", "perMark", "ticks"]);

async function editDialog(t) {
  const data = await DialogV2().prompt({
    window: { title: game.i18n.format("GMTAB.Trackers.EditTitle", { name: t.name }), icon: TYPES[t.type].icon },
    position: { width: 460 },
    content: dialogContent(t),
    ok: {
      label: loc("GMTAB.Trackers.Save"),
      callback: (event, button) => Object.fromEntries(new FormData(button.form))
    },
    render: (event, dialog) => {
      const el = dialog.element;
      const sel = el.querySelector('[name="mode"]');
      if (!sel) return;
      const sync = () => el.querySelectorAll("fieldset[data-mode]").forEach((f) => { f.hidden = !f.dataset.mode.split(" ").includes(sel.value); });
      sel.addEventListener("change", sync);
      sync();
    },
    rejectClose: false
  });
  if (!data) return;
  const patch = {};
  for (const [k, v] of Object.entries(data)) {
    if (NUMERIC.has(k)) patch[k] = num(v);
    else if (!["defaultColor", "defaultColorB", "visible", "triggers", "linkTo", "linkAction", "linkOn", "color", "colorB"].includes(k)) patch[k] = v;
  }
  patch.color = data.defaultColor ? "" : data.color;
  if (t.type === "tug") patch.colorB = data.defaultColorB ? "" : data.colorB;
  patch.visible = "visible" in data;
  patch.triggers = parseTriggers(data.triggers);
  patch.link = { to: data.linkTo || "", action: data.linkAction, on: data.linkOn };
  await patchItem(t.id, patch);
}

/* ------------------------------ cards ------------------------------ */

function card(t, index, total) {
  const set = (patch) => patchItem(t.id, patch);
  const hb = (ic, tip, fn, disabled = false, on = false) =>
    h("button", { type: "button", class: on ? "on" : null, "data-tooltip": tip, "aria-label": tip, onclick: fn, disabled }, icon(ic));
  const sceneName = t.scene && game.scenes.has(t.scene) ? game.scenes.get(t.scene).name : null;
  return h("article", { class: `gm-tab-tracker type-${t.type}` },
    h("header", {},
      icon(TYPES[t.type].icon),
      h("strong", { class: "gm-tab-tr-name" }, t.name),
      hb("fa-solid fa-chevron-up", loc("GMTAB.Config.MoveUp"), () => moveItem(t.id, -1), index === 0),
      hb("fa-solid fa-chevron-down", loc("GMTAB.Config.MoveDown"), () => moveItem(t.id, 1), index === total - 1),
      hb(t.visible ? "fa-solid fa-eye" : "fa-solid fa-eye-slash", loc(t.visible ? "GMTAB.Trackers.HideFromPlayers" : "GMTAB.Trackers.ShowToPlayers"), () => set({ visible: !t.visible }), false, t.visible),
      hb("fa-solid fa-comment", loc("GMTAB.Trackers.Share"), () => { const card = chatCard(t); return postChat(card.content, t, card.flags); }),
      hb("fa-solid fa-gear", loc("GMTAB.Trackers.Edit"), () => editDialog(t)),
      hb("fa-solid fa-trash", loc("GMTAB.Trackers.Delete"), async () => {
        if (getSetting(FEATURE, "confirmDelete")) {
          const ok = await DialogV2().confirm({
            window: { title: loc("GMTAB.Trackers.Delete") },
            content: `<p>${esc(game.i18n.format("GMTAB.Trackers.DeleteConfirm", { name: t.name }))}</p>`,
            rejectClose: false
          });
          if (!ok) return;
        }
        await removeItem(t.id);
      })),
    sceneName ? h("div", { class: "gm-tab-tr-badge" }, icon("fa-solid fa-map"), ` ${sceneName}`) : null,
    renderBody(t, set),
    t.notes ? h("p", { class: "gm-tab-tr-notes" }, t.notes) : null,
    controls(t));
}

async function renderTrackers(container) {
  container.classList.add("gm-tab-trackers");
  let chosen = "clock";
  const typeSel = h("select", { onchange: (ev) => { chosen = ev.target.value; } },
    Object.keys(TYPES).map((k) => h("option", { value: k }, loc(`GMTAB.Trackers.Type.${k}`))));
  const filterSel = h("select", {
    "data-tooltip": loc("GMTAB.Trackers.FilterLabel"), "aria-label": loc("GMTAB.Trackers.FilterLabel"),
    onchange: (ev) => { setFilter(ev.target.value); state.api?.invalidate(FEATURE); }
  },
  h("option", { value: "all", selected: getFilter() === "all" }, loc("GMTAB.Trackers.Filter.all")),
  h("option", { value: "scene", selected: getFilter() === "scene" }, loc("GMTAB.Trackers.Filter.scene")));

  container.append(
    h("div", { class: "gm-tab-tr-add" }, typeSel,
      h("button", {
        type: "button", onclick: async () => {
          const t = defaults(chosen);
          if (getFilter() === "scene") t.scene = game.scenes.viewed?.id ?? "";
          await addItem(t);
          editDialog(t);
        }
      }, icon("fa-solid fa-plus"), ` ${loc("GMTAB.Trackers.Add")}`)),
    h("div", { class: "gm-tab-tr-add" }, filterSel));

  const all = getItems();
  const items = getFilter() === "scene" ? all.filter(inScene) : all;
  if (!items.length) container.append(h("p", { class: "gm-tab-empty" }, loc("GMTAB.Trackers.Empty")));
  items.forEach((t) => container.append(card(t, all.findIndex((x) => x.id === t.id), all.length)));
}

export const clocksCounters = {
  id: FEATURE,
  label: "GMTAB.Trackers.Label",
  description: "GMTAB.Trackers.Description",
  icon: "fa-solid fa-hourglass-half",
  defaultEnabled: true,
  settings: {
    items: { type: Array, default: [], hidden: true },
    rollMode: {
      name: "GMTAB.Trackers.S.RollMode", hint: "GMTAB.Trackers.S.RollModeHint", type: String, default: "publicroll",
      choices: { publicroll: "GMTAB.Trackers.S.Public", gmroll: "GMTAB.Trackers.S.GM", blindroll: "GMTAB.Trackers.S.Blind", selfroll: "GMTAB.Trackers.S.Self" }
    },
    shareMode: {
      name: "GMTAB.Trackers.S.ShareMode", hint: "GMTAB.Trackers.S.ShareModeHint", type: String, default: "public",
      choices: { public: "GMTAB.Trackers.S.Public", gm: "GMTAB.Trackers.S.GMOnly" }
    },
    confirmDelete: { name: "GMTAB.Trackers.S.ConfirmDelete", type: Boolean, default: true },
    playerDisplay: { name: "GMTAB.Trackers.S.PlayerDisplay", hint: "GMTAB.Trackers.S.PlayerDisplayHint", type: Boolean, default: true },
    gmPreview: { name: "GMTAB.Trackers.S.GmPreview", hint: "GMTAB.Trackers.S.GmPreviewHint", type: Boolean, default: false }
  },
  render: renderTrackers,
  onReady(api) {
    refreshHud();
    Hooks.on("gmTab.featureChanged", (featureId) => { if (featureId === FEATURE) refreshHud(); });
    for (const hook of ["canvasReady", "updateScene", "createScene", "deleteScene"]) {
      Hooks.on(hook, () => { refreshHud(); api.invalidate(FEATURE); });
    }
  }
};
