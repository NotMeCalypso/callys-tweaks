import { MODULE_ID } from "./constants.mjs";
import { state } from "./state.mjs";
import { getFeatures, isFeatureEnabled, getSetting, setSetting, settingKey, loc } from "./registry.mjs";
import { collectEntries, nativeInfo, scanNative } from "./layout.mjs";
import { h, icon } from "./dom.mjs";

const { ApplicationV2 } = foundry.applications.api;

const FilePickerClass = () => foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;

export class GMTabConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "gm-tab-config",
    classes: ["gm-tab-config"],
    tag: "div",
    window: { title: "GMTAB.Config.Title", icon: "fa-solid fa-user-shield", resizable: true },
    position: { width: 640, height: 720 }
  };

  async _renderHTML() {
    scanNative();
    const root = h("div", { class: "gm-tab-config-root" });
    root.append(
      this._placement(),
      this._order(),
      this._bundlePicker(),
      await this._features()
    );
    return root;
  }

  _replaceHTML(result, content) {
    const top = content.scrollTop;
    content.replaceChildren(result);
    content.scrollTop = top;
  }

  /* -------------------------------------------------------------- */

  _section(titleKey, hintKey, ...kids) {
    return h("section", { class: "gm-tab-cfg-section" },
      h("h3", {}, loc(titleKey)),
      hintKey ? h("p", { class: "hint" }, loc(hintKey)) : null,
      ...kids);
  }

  _placement() {
    const bundledIds = new Set(game.settings.get(MODULE_ID, "bundled"));
    const cur = game.settings.get(MODULE_ID, "placeAfter");
    const opts = [
      { v: "__start__", t: loc("GMTAB.Config.PlaceStart") },
      ...[...nativeInfo.values()].filter((n) => !bundledIds.has(n.id))
        .map((n) => ({ v: n.id, t: game.i18n.format("GMTAB.Config.PlaceAfter", { tab: n.label }) })),
      { v: "__end__", t: loc("GMTAB.Config.PlaceEnd") }
    ];
    const select = h("select", {
      onchange: (ev) => game.settings.set(MODULE_ID, "placeAfter", ev.target.value)
    }, opts.map((o) => h("option", { value: o.v, selected: o.v === cur }, o.t)));
    return this._section("GMTAB.Config.Placement", "GMTAB.Config.PlacementHint",
      h("div", { class: "form-group" }, h("label", {}, loc("GMTAB.Config.PlacementLabel")), h("div", { class: "form-fields" }, select)));
  }

  _order() {
    const entries = collectEntries();
    const list = h("ol", { class: "gm-tab-order" });
    const move = async (from, to) => {
      if (to < 0 || to >= entries.length || from === to) return;
      const ids = entries.map((e) => e.id);
      const [x] = ids.splice(from, 1);
      ids.splice(to, 0, x);
      await game.settings.set(MODULE_ID, "order", ids);
      this.render();
    };
    if (!entries.length) list.append(h("li", { class: "gm-tab-empty" }, loc("GMTAB.Empty")));
    entries.forEach((e, i) => {
      list.append(h("li", {
        class: "gm-tab-order-row", draggable: "true",
        ondragstart: (ev) => ev.dataTransfer.setData("text/plain", String(i)),
        ondragover: (ev) => ev.preventDefault(),
        ondrop: (ev) => { ev.preventDefault(); move(Number(ev.dataTransfer.getData("text/plain")), i); }
      },
      icon("fa-solid fa-grip-lines gm-tab-grip"),
      icon(e.icon ?? "fa-solid fa-circle"),
      h("span", { class: "gm-tab-order-label" }, e.label),
      h("span", { class: "gm-tab-tag" }, e.kind === "native" ? loc("GMTAB.Config.TagNative") : e.featureLabel),
      h("button", { type: "button", "aria-label": loc("GMTAB.Config.MoveUp"), disabled: i === 0, onclick: () => move(i, i - 1) }, icon("fa-solid fa-arrow-up")),
      h("button", { type: "button", "aria-label": loc("GMTAB.Config.MoveDown"), disabled: i === entries.length - 1, onclick: () => move(i, i + 1) }, icon("fa-solid fa-arrow-down"))
      ));
    });
    return this._section("GMTAB.Config.Order", "GMTAB.Config.OrderHint", list);
  }

  _bundlePicker() {
    const bundled = new Set(game.settings.get(MODULE_ID, "bundled"));
    const grid = h("div", { class: "gm-tab-bundle-grid" });
    for (const info of nativeInfo.values()) {
      grid.append(h("label", { class: "gm-tab-bundle-item" },
        h("input", {
          type: "checkbox", checked: bundled.has(info.id),
          onchange: async (ev) => {
            const ids = collectEntries().map((e) => e.id);
            const next = new Set(game.settings.get(MODULE_ID, "bundled"));
            if (ev.target.checked) { next.add(info.id); ids.push(`native:${info.id}`); } else next.delete(info.id);
            await game.settings.set(MODULE_ID, "order", ids);
            await game.settings.set(MODULE_ID, "bundled", [...next]);
            this.render();
          }
        }),
        icon(info.icon), " ", info.label));
    }
    if (!nativeInfo.size) grid.append(h("p", { class: "gm-tab-empty" }, loc("GMTAB.Config.NoNative")));
    return this._section("GMTAB.Config.Bundle", "GMTAB.Config.BundleHint", grid);
  }

  async _features() {
    const wrap = this._section("GMTAB.Config.Features", "GMTAB.Config.FeaturesHint");
    for (const f of getFeatures()) {
      const body = h("div", { class: "gm-tab-feature-body" });
      if (f.description) body.append(h("p", { class: "hint" }, loc(f.description)));
      body.append(h("div", { class: "form-group" },
        h("label", {}, loc("GMTAB.Config.Enabled")),
        h("div", { class: "form-fields" }, h("input", {
          type: "checkbox", checked: isFeatureEnabled(f.id),
          onchange: async (ev) => { await game.settings.set(MODULE_ID, settingKey(f.id, "enabled"), ev.target.checked); this.render(); }
        }))));
      for (const [key, s] of Object.entries(f.settings ?? {})) {
        if (s.hidden) continue;
        body.append(this._field(f, key, s));
      }
      if (typeof f.renderConfig === "function") {
        const slot = h("div", { class: "gm-tab-feature-custom" });
        body.append(slot);
        try {
          await f.renderConfig(slot, { feature: f, api: state.api, rerender: () => this.render() });
        } catch (err) { console.error(`${MODULE_ID} | renderConfig of "${f.id}" failed`, err); }
      }
      wrap.append(h("details", { class: "gm-tab-feature", open: true },
        h("summary", {}, icon(f.icon), " ", loc(f.label)), body));
    }
    return wrap;
  }

  _field(f, key, s) {
    const val = getSetting(f.id, key);
    const save = (v) => setSetting(f.id, key, v);
    let input;
    if (s.choices) {
      input = h("select", { onchange: (ev) => save(ev.target.value) },
        Object.entries(s.choices).map(([v, t]) => h("option", { value: v, selected: v === val }, loc(t) || t)));
    } else if (s.type === Boolean) {
      input = h("input", { type: "checkbox", checked: !!val, onchange: (ev) => save(ev.target.checked) });
    } else if (s.type === Number) {
      input = h("input", {
        type: "number", value: val, min: s.range?.min, max: s.range?.max, step: s.range?.step,
        onchange: (ev) => save(Number(ev.target.value))
      });
    } else {
      input = h("input", { type: "text", value: val ?? "", onchange: (ev) => save(ev.target.value) });
      if (s.filePicker) {
        const browse = h("button", {
          type: "button", class: "gm-tab-browse", "data-tooltip": loc("GMTAB.Config.Browse"),
          onclick: () => new (FilePickerClass())({
            type: s.filePicker === true ? "any" : s.filePicker, current: input.value,
            callback: (path) => { input.value = path; save(path); }
          }).render({ force: true })
        }, icon("fa-solid fa-file-import"));
        return h("div", { class: "form-group" }, h("label", {}, loc(s.name)),
          h("div", { class: "form-fields" }, input, browse), s.hint ? h("p", { class: "hint" }, loc(s.hint)) : null);
      }
    }
    return h("div", { class: "form-group" }, h("label", {}, loc(s.name)),
      h("div", { class: "form-fields" }, input), s.hint ? h("p", { class: "hint" }, loc(s.hint)) : null);
  }
}
