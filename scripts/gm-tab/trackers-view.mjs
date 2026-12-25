import { h, icon } from "./dom.mjs";
import { loc } from "./registry.mjs";
import { chainOf, clamp, cmpSymbol, DEFAULT_COLORS, BOXES, TICKS_PER_BOX, perMark } from "./trackers-model.mjs";

const polar = (r, deg) => { const a = (deg * Math.PI) / 180; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };

function clockSVG(t) {
  const n = t.segments, step = 360 / n;
  let paths = "";
  for (let i = 0; i < n; i++) {
    const [x0, y0] = polar(46, -90 + i * step);
    const [x1, y1] = polar(46, -90 + (i + 1) * step);
    paths += `<path data-i="${i}" class="seg${i < t.filled ? " on" : ""}" d="M50 50 L${x0.toFixed(2)} ${y0.toFixed(2)} A46 46 0 ${step > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z"/>`;
  }
  return `<svg viewBox="0 0 100 100" class="gm-tab-clock" role="img" aria-label="${t.filled}/${n}">${paths}</svg>`;
}

function ringSVG(pct) {
  const C = 2 * Math.PI * 40;
  return `<svg viewBox="0 0 100 100" class="gm-tab-ring" role="img" aria-label="${pct}%">
    <circle cx="50" cy="50" r="40" class="track"/>
    <circle cx="50" cy="50" r="40" class="value" stroke-dasharray="${((pct / 100) * C).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 50 50)"/>
    <text x="50" y="56" text-anchor="middle">${pct}%</text></svg>`;
}

function counterBody(t, set) {
  const span = t.max - t.min;
  const pct = Math.round(((t.value - t.min) / span) * 100);
  switch (t.format) {
    case "ring": {
      const wrap = h("div", { class: "gm-tab-ring-wrap" });
      wrap.innerHTML = ringSVG(pct);
      return wrap;
    }
    case "fraction": return h("div", { class: "gm-tab-big" }, `${t.value} / ${t.max}`);
    case "number": return h("div", { class: "gm-tab-big" }, String(t.value));
    case "countdown": return h("div", { class: "gm-tab-big" }, String(t.max - t.value), h("small", {}, ` ${loc("GMTAB.Trackers.Remaining")}`));
    case "pips": {
      if (span <= 40) {
        const row = h("div", { class: "gm-tab-pips" });
        for (let i = 0; i < span; i++) {
          const filled = i < t.value - t.min;
          row.append(h("span", {
            class: `gm-tab-pip${filled ? " on" : ""}`, role: "button",
            onclick: set ? () => set({ value: t.min + (i + 1 === t.value - t.min ? i : i + 1) }) : null
          }));
        }
        return row;
      }
    } // falls through to bar for long ranges
    default:
      return h("div", { class: "gm-tab-bar" }, h("div", { class: "fill", style: `width:${clamp(pct, 0, 100)}%` }), h("span", {}, `${pct}%`));
  }
}

function poolBody(t) {
  if (t.mode === "escalation") {
    return h("div", { class: "gm-tab-big" }, String(t.esc), h("small", {}, ` / ${t.escCap}`));
  }
  const rule = t.mode === "usage"
    ? game.i18n.format(`GMTAB.Trackers.Rule.usage.${t.direction}`, { cmp: cmpSymbol(t.on), t: t.threshold })
    : game.i18n.format(`GMTAB.Trackers.Rule.pool.${t.direction}`, { cmp: cmpSymbol(t.on), t: t.threshold });
  if (t.mode === "usage") {
    const chain = h("div", { class: "gm-tab-chain" }, chainOf(t).map((d) => h("span", { class: d === t.die ? "on" : "" }, `d${d}`)));
    return h("div", { class: "gm-tab-pool" },
      t.die ? h("div", { class: "gm-tab-bigdie" }, `d${t.die}`) : h("div", { class: "gm-tab-bigdie depleted" }, loc("GMTAB.Trackers.DepletedShort")),
      chain, h("div", { class: "gm-tab-rule" }, rule));
  }
  const dice = h("div", { class: "gm-tab-dice" });
  const shown = Math.min(t.count, 30);
  for (let i = 0; i < shown; i++) dice.append(h("span", { class: "gm-tab-die" }, `d${t.size}`));
  if (!t.count) dice.append(h("span", { class: "gm-tab-empty" }, loc("GMTAB.Trackers.PoolEmptyShort")));
  return h("div", { class: "gm-tab-pool" },
    h("div", { class: "gm-tab-big" }, `${t.count}`, h("small", {}, ` / ${t.max}  (d${t.size})`)), dice,
    h("div", { class: "gm-tab-rule" }, rule));
}

const TICK_LINES = ["3,3 17,17", "17,3 3,17", "2,10 18,10", "10,2 10,18"];
function progressBody(t) {
  const row = h("div", { class: "gm-tab-progress" });
  for (let b = 0; b < BOXES; b++) {
    const n = clamp(t.ticks - b * TICKS_PER_BOX, 0, TICKS_PER_BOX);
    const lines = TICK_LINES.slice(0, n).map((l) => { const [a, c] = l.split(" "); const [x1, y1] = a.split(","); const [x2, y2] = c.split(","); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }).join("");
    const box = h("span", { class: "box" });
    box.innerHTML = `<svg viewBox="0 0 20 20"><rect x="1" y="1" width="18" height="18" rx="2"/>${lines}</svg>`;
    row.append(box);
  }
  const rank = t.rank === "custom" ? loc("GMTAB.Trackers.Rank.custom") : loc(`GMTAB.Trackers.Rank.${t.rank}`);
  return h("div", { class: "gm-tab-progress-wrap" }, row,
    h("div", { class: "gm-tab-rule" }, `${rank} · ${game.i18n.format("GMTAB.Trackers.TicksPerMark", { n: perMark(t) })} · ${Math.floor(t.ticks / TICKS_PER_BOX)}/${BOXES}`));
}

function tugBody(t) {
  const cells = 2 * t.reach + 1;
  const marker = t.reach - t.pos; // +pos favours side A (left)
  const track = h("div", { class: "gm-tab-tug-track" });
  for (let i = 0; i < cells; i++) {
    const side = i < t.reach ? "a" : i > t.reach ? "b" : "mid";
    track.append(h("span", { class: `cell ${side}${i === marker ? " marker" : ""}` }));
  }
  const win = t.pos === t.reach ? "A" : t.pos === -t.reach ? "B" : null;
  return h("div", { class: "gm-tab-tug" },
    h("div", { class: "gm-tab-tug-names" },
      h("span", { class: `a${win === "A" ? " winner" : ""}` }, t.sideA),
      h("span", { class: `b${win === "B" ? " winner" : ""}` }, t.sideB)),
    track);
}

/** Visual body of a tracker. `set(patch)` makes clock segments and pips clickable; omit it for static output. */
export function renderBody(t, set = null) {
  const color = t.color || DEFAULT_COLORS[t.type];
  const style = `--tr-color:${color};--tr-color-b:${t.colorB || DEFAULT_COLORS.tugB}`;
  let inner;
  switch (t.type) {
    case "clock": {
      inner = h("div", { class: "gm-tab-clock-wrap" });
      inner.innerHTML = clockSVG(t) + `<div class="gm-tab-clock-label">${t.filled} / ${t.segments}</div>`;
      if (set) inner.querySelectorAll("path[data-i]").forEach((p) => p.addEventListener("click", () => {
        const i = Number(p.dataset.i);
        set({ filled: i + 1 === t.filled ? i : i + 1 });
      }));
      break;
    }
    case "counter": inner = counterBody(t, set); break;
    case "pool": inner = poolBody(t); break;
    case "tug": inner = tugBody(t); break;
    case "progress": inner = progressBody(t); break;
  }
  return h("div", { class: `gm-tab-tr-body type-${t.type}`, style }, inner);
}


