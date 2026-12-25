import { MODULE_ID } from "./constants.mjs";
import { getSetting, settingKey, loc } from "./registry.mjs";
import { h, icon } from "./dom.mjs";

const FEATURE = "html-wrapper";
const DEFAULT_ICON = "fa-solid fa-file-code";
const SANDBOX = "allow-scripts allow-forms allow-popups allow-modals allow-downloads";

const wrappers = () => foundry.utils.deepClone(getSetting(FEATURE, "wrappers") ?? []);

function resolveSrc(path) {
  if (/^(https?:)?\/\//i.test(path)) return path;
  let clean = path;
  try { clean = encodeURI(decodeURI(path)); } catch (_) { /* keep as is */ }
  return foundry.utils.getRoute(clean);
}

function renderWrapper(container, w, sandbox) {
  container.classList.add("gm-tab-html-wrapper");
  if (!w.path) {
    container.append(h("p", { class: "gm-tab-empty" }, loc("GMTAB.HtmlWrapper.NoFile")));
    return;
  }
  const src = resolveSrc(w.path);
  const frame = h("iframe", {
    class: "gm-tab-frame", src, title: w.name || "HTML", allowfullscreen: true,
    sandbox: sandbox ? SANDBOX : null
  });
  const reload = () => { const s = frame.src; frame.src = "about:blank"; setTimeout(() => { frame.src = s; }, 50); };
  container.append(
    h("div", { class: "gm-tab-frame-bar" },
      h("span", { class: "gm-tab-frame-name" }, w.name || w.path),
      h("button", { type: "button", "data-tooltip": loc("GMTAB.HtmlWrapper.Reload"), "aria-label": loc("GMTAB.HtmlWrapper.Reload"), onclick: reload }, icon("fa-solid fa-rotate")),
      h("button", { type: "button", "data-tooltip": loc("GMTAB.HtmlWrapper.OpenExternal"), "aria-label": loc("GMTAB.HtmlWrapper.OpenExternal"), onclick: () => window.open(src, "_blank", "noopener") }, icon("fa-solid fa-up-right-from-square"))
    ),
    frame
  );
}

export const htmlWrapper = {
  id: FEATURE,
  label: "GMTAB.HtmlWrapper.Label",
  description: "GMTAB.HtmlWrapper.Description",
  icon: DEFAULT_ICON,
  defaultEnabled: true,
  settings: {
    wrappers: { type: Array, default: [], hidden: true },
    sandbox: {
      name: "GMTAB.HtmlWrapper.Sandbox",
      hint: "GMTAB.HtmlWrapper.SandboxHint",
      type: Boolean,
      default: false
    }
  },

  subtabs() {
    const sandbox = !!getSetting(FEATURE, "sandbox");
    return wrappers().map((w) => ({
      id: w.id,
      label: w.name || loc("GMTAB.HtmlWrapper.DefaultName"),
      icon: w.icon || DEFAULT_ICON,
      sig: JSON.stringify([w.path, sandbox, w.name]),
      render: (container) => renderWrapper(container, w, sandbox)
    }));
  },

  renderConfig(slot, ctx) {
    const key = settingKey(FEATURE, "wrappers");
    const list = wrappers();
    const persist = () => game.settings.set(MODULE_ID, key, list);
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;

    slot.append(h("h4", {}, loc("GMTAB.HtmlWrapper.Pages")));
    if (!list.length) slot.append(h("p", { class: "hint" }, loc("GMTAB.HtmlWrapper.NoPages")));

    list.forEach((w, i) => {
      const path = h("input", {
        type: "text", value: w.path ?? "", placeholder: loc("GMTAB.HtmlWrapper.PathPlaceholder"),
        onchange: (ev) => { w.path = ev.target.value.trim(); persist(); }
      });
      slot.append(h("div", { class: "gm-tab-wrapper-row" },
        h("input", { type: "text", class: "gm-tab-w-name", value: w.name ?? "", placeholder: loc("GMTAB.HtmlWrapper.NamePlaceholder"), onchange: (ev) => { w.name = ev.target.value; persist(); } }),
        h("input", { type: "text", class: "gm-tab-w-icon", value: w.icon ?? DEFAULT_ICON, placeholder: "fa-solid fa-file-code", "data-tooltip": loc("GMTAB.HtmlWrapper.IconHint"), onchange: (ev) => { w.icon = ev.target.value.trim() || DEFAULT_ICON; persist(); } }),
        path,
        h("button", {
          type: "button", "data-tooltip": loc("GMTAB.Config.Browse"), "aria-label": loc("GMTAB.Config.Browse"),
          onclick: () => new FP({
            type: "any", current: path.value,
            callback: (p) => { path.value = p; w.path = p; persist(); }
          }).render({ force: true })
        }, icon("fa-solid fa-file-import")),
        h("button", {
          type: "button", "data-tooltip": loc("GMTAB.HtmlWrapper.Remove"), "aria-label": loc("GMTAB.HtmlWrapper.Remove"),
          onclick: async () => { list.splice(i, 1); await persist(); ctx.rerender(); }
        }, icon("fa-solid fa-trash"))
      ));
    });

    slot.append(h("button", {
      type: "button", class: "gm-tab-add",
      onclick: async () => {
        list.push({ id: foundry.utils.randomID(), name: loc("GMTAB.HtmlWrapper.DefaultName"), icon: DEFAULT_ICON, path: "" });
        await persist();
        ctx.rerender();
      }
    }, icon("fa-solid fa-plus"), " ", loc("GMTAB.HtmlWrapper.Add")));
  }
};
