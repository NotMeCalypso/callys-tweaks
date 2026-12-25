import { getSetting, setSetting, loc } from "./registry.mjs";

export const FEATURE = "clocks-counters";

export const TYPES = {
  clock: { icon: "fa-solid fa-circle-half-stroke" },
  counter: { icon: "fa-solid fa-gauge-high" },
  pool: { icon: "fa-solid fa-dice-d20" },
  tug: { icon: "fa-solid fa-arrows-left-right" },
  progress: { icon: "fa-solid fa-bars-progress" }
};
export const RANKS = { troublesome: 12, dangerous: 8, formidable: 4, extreme: 2, epic: 1 }; // ticks per mark
export const TICKS_PER_BOX = 4;
export const BOXES = 10;
export const MAX_TICKS = TICKS_PER_BOX * BOXES;
export const perMark = (t) => (t.rank === "custom" ? Math.max(1, int(t.perMark, 4)) : RANKS[t.rank] ?? 4);
export const DEFAULT_COLORS = { clock: "#d9534f", counter: "#4a90d9", pool: "#8e6bbf", tug: "#4a90d9", tugB: "#d9534f", progress: "#3aa675" };
export const DEFAULT_CHAIN = "4,6,8,10,12";

export const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
export const int = (v, d = 0) => Math.round(num(v, d));
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const cmpSymbol = (on) => (on === "gte" ? "≥" : "≤");

/* ------------------------------ storage ------------------------------ */

export const getItems = () => foundry.utils.deepClone(getSetting(FEATURE, "items") ?? []);
export const saveItems = (items) => setSetting(FEATURE, "items", items);

export async function patchItem(id, patch, depth = 0) {
  const items = getItems();
  const i = items.findIndex((t) => t.id === id);
  if (i < 0) return;
  const before = items[i];
  const after = normalize({ ...before, ...patch });
  items[i] = after;
  await saveItems(items);
  await fireEffects(before, after, depth);
}

/** Threshold triggers and linked trackers. */
async function fireEffects(before, after, depth) {
  const mb = metric(before), ma = metric(after);
  for (const trig of after.triggers ?? []) {
    const hit = (m) => (trig.when === "lte" ? m <= trig.at : m >= trig.at);
    if (!hit(mb) && hit(ma)) {
      const card = chatCard(after, trig.text);
      await postChat(card.content, after, card.flags);
    }
  }
  const link = after.link;
  const fires = link?.on === "complete" ? !isComplete(before) && isComplete(after)
    : link?.on === "change" ? amount(after) !== amount(before)
    : amount(after) > amount(before);
  if (link?.to && depth < 5 && fires) {
    const target = getItems().find((t) => t.id === link.to);
    if (target) {
      const patch = link.action === "reset" ? resetPatch(target) : link.action === "complete" ? completePatch(target) : advancePatch(target);
      if (Object.keys(patch).length) await patchItem(target.id, patch, depth + 1);
    }
  }
}

/** The number triggers compare against. */
export function metric(t) {
  switch (t.type) {
    case "clock": return t.filled;
    case "counter": return t.value;
    case "progress": return Math.floor(t.ticks / TICKS_PER_BOX);
    case "tug": return t.pos;
    case "pool": return t.mode === "usage" ? t.die : t.mode === "pool" ? t.count : t.esc;
  }
  return 0;
}

/** How far along a tracker is, as one number (used to detect increases for links). */
export function amount(t) {
  switch (t.type) {
    case "clock": return t.filled;
    case "counter": return t.value - t.min;
    case "progress": return t.ticks;
    case "tug": return Math.abs(t.pos);
    case "pool": {
      if (t.mode === "escalation") return t.esc;
      if (t.mode === "pool") return t.direction === "down" ? t.max - t.count : t.count;
      const ch = chainOf(t);
      const rank = t.die === 0 ? 0 : ch.indexOf(t.die) + 1;
      return t.direction === "down" ? ch.length - rank + (t.die === 0 ? 0 : 0) : rank;
    }
  }
  return 0;
}

export function isComplete(t) {
  switch (t.type) {
    case "clock": return t.filled >= t.segments;
    case "counter": return t.value >= t.max;
    case "progress": return t.ticks >= MAX_TICKS;
    case "tug": return Math.abs(t.pos) >= t.reach;
    case "pool":
      if (t.mode === "escalation") return t.esc >= t.escCap;
      if (t.mode === "pool") return t.direction === "down" ? t.count <= 0 : t.count >= t.max;
      return t.direction === "down" ? t.die === 0 : t.die === chainOf(t).at(-1);
  }
  return false;
}

export function advancePatch(t) {
  switch (t.type) {
    case "clock": return { filled: t.filled + 1 };
    case "counter": return { value: t.value + t.step };
    case "progress": return { ticks: t.ticks + perMark(t) };
    case "pool":
      if (t.mode === "escalation") return { esc: t.esc + t.escStep };
      if (t.mode === "pool") return { count: t.count + (t.direction === "down" ? -1 : 1) };
      return { die: dieAfter(t, t.direction) };
  }
  return {};
}

export function resetPatch(t) {
  switch (t.type) {
    case "clock": return { filled: 0 };
    case "counter": return { value: t.min };
    case "progress": return { ticks: 0 };
    case "tug": return { pos: 0 };
    case "pool": return t.mode === "escalation" ? { esc: 0 } : t.mode === "pool" ? { count: t.startCount } : { die: t.startDie };
  }
  return {};
}

export function completePatch(t) {
  switch (t.type) {
    case "clock": return { filled: t.segments };
    case "counter": return { value: t.max };
    case "progress": return { ticks: MAX_TICKS };
    case "pool":
      if (t.mode === "escalation") return { esc: t.escCap };
      if (t.mode === "pool") return { count: t.direction === "down" ? 0 : t.max };
      return { die: t.direction === "down" ? 0 : chainOf(t).at(-1) };
  }
  return {};
}

export const inScene = (t) => !t.scene || !game.scenes.has(t.scene) || game.scenes.viewed?.id === t.scene;

export const triggersToText = (t) => (t.triggers ?? []).map((x) => `${x.when === "lte" ? "<=" : ">="}${x.at}: ${x.text}`).join("\n");
export function parseTriggers(text) {
  return String(text ?? "").split("\n").map((line) => {
    const m = line.match(/^\s*(<=|>=|≤|≥)?\s*(-?\d+)\s*[:：]\s*(.+?)\s*$/);
    return m ? { when: m[1] === "<=" || m[1] === "≤" ? "lte" : "gte", at: Number(m[2]), text: m[3] } : null;
  }).filter(Boolean);
}

export async function addItem(item) {
  const items = getItems();
  items.push(normalize(item));
  await saveItems(items);
}

export async function removeItem(id) {
  await saveItems(getItems().filter((t) => t.id !== id));
}

export async function moveItem(id, delta) {
  const items = getItems();
  const i = items.findIndex((t) => t.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  await saveItems(items);
}

/* ------------------------------ defaults ------------------------------ */

export function defaults(type) {
  const base = { id: foundry.utils.randomID(), type, name: loc(`GMTAB.Trackers.New.${type}`), notes: "", color: "", visible: false, scene: "", triggers: [], link: { to: "", action: "advance", on: "increase" } };
  switch (type) {
    case "clock": return { ...base, segments: 6, filled: 0 };
    case "counter": return { ...base, format: "bar", value: 0, min: 0, max: 10, step: 1 };
    case "pool": return {
      ...base, mode: "usage",
      chain: DEFAULT_CHAIN, die: 8, startDie: 8, direction: "down", on: "lte", threshold: 2,
      size: 6, count: 5, startCount: 5, max: 10,
      esc: 0, escCap: 6, escStep: 1
    };
    case "progress": return { ...base, rank: "dangerous", perMark: 4, ticks: 0 };
    case "tug": return { ...base, sideA: loc("GMTAB.Trackers.Tug.DefaultA"), sideB: loc("GMTAB.Trackers.Tug.DefaultB"), reach: 5, pos: 0, step: 1, colorB: "" };
    default: return base;
  }
}

/* ------------------------------ rules ------------------------------ */

export function chainOf(t) {
  const list = String(t.chain ?? "").split(/[^0-9]+/).map(Number).filter((n) => n > 1);
  const uniq = [...new Set(list)].sort((a, b) => a - b);
  return uniq.length ? uniq : DEFAULT_CHAIN.split(",").map(Number);
}

const snap = (die, chain) => {
  if (!die) return 0;
  return chain.reduce((best, c) => (Math.abs(c - die) < Math.abs(best - die) ? c : best), chain[0]);
};

/** The die one step along the chain in direction "down" or "up" (0 = depleted). */
export function dieAfter(t, dir) {
  const ch = chainOf(t);
  const i = ch.indexOf(t.die);
  if (dir === "down") return t.die === 0 ? 0 : i <= 0 ? 0 : ch[i - 1];
  if (t.die === 0) return ch[0];
  return i < 0 ? t.die : ch[Math.min(i + 1, ch.length - 1)];
}

export const meets = (t, result) => (t.on === "gte" ? result >= t.threshold : result <= t.threshold);

export function normalize(t) {
  const o = { ...t };
  o.name = String(o.name ?? "").trim() || loc(`GMTAB.Trackers.New.${o.type}`);
  o.notes = String(o.notes ?? "");
  o.color = /^#[0-9a-f]{6}$/i.test(o.color ?? "") ? o.color : "";
  o.visible = !!o.visible;
  o.scene = String(o.scene ?? "");
  o.triggers = (Array.isArray(o.triggers) ? o.triggers : [])
    .map((x) => ({ when: x?.when === "lte" ? "lte" : "gte", at: int(x?.at, 0), text: String(x?.text ?? "").trim() }))
    .filter((x) => x.text);
  o.link = {
    to: o.link?.to && o.link.to !== o.id ? String(o.link.to) : "",
    action: ["advance", "reset", "complete"].includes(o.link?.action) ? o.link.action : "advance",
    on: ["complete", "increase", "change"].includes(o.link?.on) ? o.link.on : "increase"
  };
  switch (o.type) {
    case "clock":
      o.segments = clamp(int(o.segments, 6), 2, 24);
      o.filled = clamp(int(o.filled, 0), 0, o.segments);
      break;
    case "counter":
      o.min = int(o.min, 0);
      o.max = Math.max(int(o.max, 10), o.min + 1);
      o.value = clamp(int(o.value, o.min), o.min, o.max);
      o.step = Math.max(1, int(o.step, 1));
      if (!["bar", "ring", "fraction", "pips", "number", "countdown"].includes(o.format)) o.format = "bar";
      break;
    case "pool": {
      if (!["usage", "pool", "escalation"].includes(o.mode)) o.mode = "usage";
      if (!["down", "up"].includes(o.direction)) o.direction = "down";
      if (!["lte", "gte"].includes(o.on)) o.on = "lte";
      o.threshold = Math.max(1, int(o.threshold, 2));
      const ch = chainOf(o);
      o.chain = ch.join(",");
      o.die = snap(int(o.die, ch[ch.length - 1]), ch);
      o.startDie = snap(int(o.startDie, o.die) || ch[ch.length - 1], ch);
      o.size = clamp(int(o.size, 6), 2, 1000);
      o.max = Math.max(1, int(o.max, 10));
      o.count = clamp(int(o.count, 0), 0, o.max);
      o.startCount = clamp(int(o.startCount, o.count), 0, o.max);
      o.escCap = Math.max(1, int(o.escCap, 6));
      o.esc = clamp(int(o.esc, 0), 0, o.escCap);
      o.escStep = Math.max(1, int(o.escStep, 1));
      break;
    }
    case "progress":
      o.rank = [...Object.keys(RANKS), "custom"].includes(o.rank) ? o.rank : "dangerous";
      o.perMark = Math.max(1, int(o.perMark, 4));
      o.ticks = clamp(int(o.ticks, 0), 0, MAX_TICKS);
      break;
    case "tug":
      o.sideA = String(o.sideA ?? "").trim() || loc("GMTAB.Trackers.Tug.DefaultA");
      o.sideB = String(o.sideB ?? "").trim() || loc("GMTAB.Trackers.Tug.DefaultB");
      o.reach = clamp(int(o.reach, 5), 1, 15);
      o.pos = clamp(int(o.pos, 0), -o.reach, o.reach);
      o.step = Math.max(1, int(o.step, 1));
      o.colorB = /^#[0-9a-f]{6}$/i.test(o.colorB ?? "") ? o.colorB : "";
      break;
  }
  return o;
}

/* ------------------------------ chat + rolls ------------------------------ */

const speaker = (t) => ChatMessage.getSpeaker({ alias: t.name });
const rollMode = () => getSetting(FEATURE, "rollMode") || "publicroll";

export async function postChat(content, t, flags = null) {
  const data = { content, speaker: speaker(t) };
  if (flags) data.flags = flags;
  if (getSetting(FEATURE, "shareMode") === "gm") data.whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
  return ChatMessage.create(data);
}

export async function rollUsage(t) {
  if (!t.die) { ui.notifications.warn(game.i18n.format("GMTAB.Trackers.Depleted", { name: t.name })); return {}; }
  const roll = await new Roll(`1d${t.die}`).evaluate();
  const hit = meets(t, roll.total);
  const next = hit ? dieAfter(t, t.direction) : t.die;
  const to = next ? `d${next}` : loc("GMTAB.Trackers.DepletedShort");
  const flavor = hit && next !== t.die
    ? game.i18n.format("GMTAB.Trackers.Usage.Changed", { name: t.name, from: t.die, to })
    : game.i18n.format("GMTAB.Trackers.Usage.Holds", { name: t.name, from: t.die });
  await roll.toMessage({ flavor, speaker: speaker(t) }, { rollMode: rollMode() });
  return hit ? { die: next } : {};
}

export async function rollPool(t) {
  if (t.count < 1) { ui.notifications.warn(game.i18n.format("GMTAB.Trackers.PoolEmpty", { name: t.name })); return {}; }
  const roll = await new Roll(`${t.count}d${t.size}`).evaluate();
  const results = roll.dice[0]?.results?.map((r) => r.result) ?? [];
  const matches = results.filter((r) => meets(t, r)).length;
  const next = t.direction === "down" ? t.count - matches : t.count + matches;
  const key = t.direction === "down" ? "GMTAB.Trackers.Pool.Lost" : "GMTAB.Trackers.Pool.Gained";
  const flavor = matches
    ? game.i18n.format(key, { name: t.name, n: matches, now: clamp(next, 0, t.max) })
    : game.i18n.format("GMTAB.Trackers.Pool.Unchanged", { name: t.name, now: t.count });
  await roll.toMessage({ flavor, speaker: speaker(t) }, { rollMode: rollMode() });
  return matches ? { count: next } : {};
}

export async function announceTug(t, winner) {
  const name = winner === "A" ? t.sideA : t.sideB;
  const card = chatCard(t, game.i18n.format("GMTAB.Trackers.Tug.Wins", { side: name, name: t.name }));
  await postChat(card.content, t, card.flags);
}

/** Plain-text summary, used as the chat card's fallback and accessible text. */
export function summaryText(t) {
  switch (t.type) {
    case "clock": return `${t.filled} / ${t.segments}`;
    case "counter": return `${t.value} / ${t.max}`;
    case "progress": return `${Math.floor(t.ticks / TICKS_PER_BOX)} / ${BOXES}`;
    case "tug": return `${t.sideA} ⇄ ${t.sideB}: ${t.pos}`;
    case "pool":
      if (t.mode === "escalation") return `${t.esc} / ${t.escCap}`;
      if (t.mode === "pool") return `${t.count} / ${t.max} (d${t.size})`;
      return t.die ? `d${t.die}` : loc("GMTAB.Trackers.DepletedShort");
  }
  return "";
}

/**
 * Chat card for a tracker. The visual is drawn client-side from a snapshot stored in the message flags
 * (chat HTML is sanitized and strips SVG and inline styles); the content is a text fallback.
 */
export function chatCard(t, note = "") {
  const snapshot = foundry.utils.deepClone(t);
  delete snapshot.notes;
  const text = note || t.notes || "";
  const content = `<div class="gm-tab-tracker-chat"><strong>${esc(t.name)}</strong><div class="gm-tab-chat-slot">${esc(summaryText(t))}</div>${text ? `<p>${esc(text)}</p>` : ""}</div>`;
  return { content, flags: { "callys-tweaks": { tracker: snapshot } } };
}

export async function rollProgress(t) {
  const score = Math.floor(t.ticks / TICKS_PER_BOX);
  const roll = await new Roll("2d10").evaluate();
  const dice = roll.dice[0]?.results?.map((r) => r.result) ?? [];
  const hits = dice.filter((r) => score > r).length;
  let result = loc(`GMTAB.Trackers.Progress.${["Miss", "Weak", "Strong"][hits]}`);
  if (dice.length === 2 && dice[0] === dice[1]) result += ` (${loc("GMTAB.Trackers.Progress.Match")})`;
  await roll.toMessage({ flavor: game.i18n.format("GMTAB.Trackers.Progress.Roll", { name: t.name, score, result }), speaker: speaker(t) }, { rollMode: rollMode() });
}
