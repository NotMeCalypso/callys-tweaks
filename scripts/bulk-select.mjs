import { MODULE_ID, opt, loc, esc } from "./common.mjs";

const lastClicked = new WeakMap();

export function initBulkSelect() {
  game.settings.register(MODULE_ID, "bulkSelect", {
    name: "CT.Settings.BulkSelect.Name",
    hint: "CT.Settings.BulkSelect.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "bulkPresets", { scope: "client", config: false, type: Object, default: {} });
  Hooks.on("renderModuleManagement", (app) => {
    try { decorate(app); } catch (err) { console.error(`${MODULE_ID} |`, err); }
  });
}

const rows = (root) => [...root.querySelectorAll(".package-list > li")];
const boxOf = (li) => li.querySelector("input[type='checkbox']");
const isVisible = (li) => !li.hidden && li.offsetParent !== null;
const visibleBoxes = (root) => rows(root).filter(isVisible).map(boxOf).filter(Boolean);

function setBox(cb, value) {
  if (cb.checked === value) return;
  cb.checked = value;
  cb.dispatchEvent(new Event("change", { bubbles: true }));
}

function decorate(app) {
  const root = app.element;
  if (!(root instanceof HTMLElement) || !opt("bulkSelect")) {
    root?.querySelector?.(".ct-bulk")?.remove();
    return;
  }
  const list = root.querySelector(".package-list");
  if (!list) return;
  list.classList.add("ct-bulk-list");
  if (!root.querySelector(".ct-bulk")) list.before(buildToolbar(root));
  if (!list.dataset.ctBulk) {
    list.dataset.ctBulk = "1";
    list.addEventListener("click", (ev) => {
      const cb = ev.target;
      if (!(cb instanceof HTMLInputElement) || cb.type !== "checkbox") return;
      const last = lastClicked.get(list);
      if (ev.shiftKey && last && last !== cb) {
        const boxes = visibleBoxes(root);
        const a = boxes.indexOf(last);
        const b = boxes.indexOf(cb);
        if (a >= 0 && b >= 0) {
          const [from, to] = a < b ? [a, b] : [b, a];
          for (let i = from; i <= to; i++) setBox(boxes[i], cb.checked);
        }
      }
      lastClicked.set(list, cb);
    });
  }
}

function buildToolbar(root) {
  const bar = document.createElement("div");
  bar.className = "ct-bulk";
  const mk = (label, icon, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<i class="${icon}"></i> ${esc(label)}`;
    b.addEventListener("click", fn);
    return b;
  };
  bar.append(
    mk(loc("CT.Bulk.SelectAll"), "fa-solid fa-square-check", () => visibleBoxes(root).forEach((c) => setBox(c, true))),
    mk(loc("CT.Bulk.DeselectAll"), "fa-regular fa-square", () => visibleBoxes(root).forEach((c) => setBox(c, false))),
    mk(loc("CT.Bulk.Invert"), "fa-solid fa-shuffle", () => visibleBoxes(root).forEach((c) => setBox(c, !c.checked)))
  );

  const presets = document.createElement("span");
  presets.className = "ct-bulk-presets";
  const select = document.createElement("select");
  const fill = () => {
    select.replaceChildren();
    const names = Object.keys(opt("bulkPresets") ?? {});
    const none = document.createElement("option");
    none.value = "";
    none.textContent = loc("CT.Bulk.Presets");
    select.append(none);
    for (const n of names) {
      const o = document.createElement("option");
      o.value = n;
      o.textContent = n;
      select.append(o);
    }
  };
  fill();
  presets.append(
    select,
    mk(loc("CT.Bulk.Apply"), "fa-solid fa-check", () => {
      const ids = (opt("bulkPresets") ?? {})[select.value];
      if (!ids) return;
      for (const li of rows(root)) {
        const cb = boxOf(li);
        const id = li.dataset.moduleId ?? cb?.name;
        if (cb && id) setBox(cb, ids.includes(id));
      }
    }),
    mk(loc("CT.Bulk.Save"), "fa-solid fa-floppy-disk", async () => {
      const name = await foundry.applications.api.DialogV2.prompt({
        window: { title: loc("CT.Bulk.SaveTitle") },
        content: `<div class="form-group"><label>${esc(loc("CT.Express.Name"))}</label><div class="form-fields"><input type="text" name="name" autofocus></div></div>`,
        ok: { label: loc("CT.Bulk.Save"), callback: (ev, btn) => new foundry.applications.ux.FormDataExtended(btn.form).object.name },
        rejectClose: false
      });
      if (!name?.trim()) return;
      const ids = rows(root)
        .map((li) => ({ cb: boxOf(li), id: li.dataset.moduleId ?? boxOf(li)?.name }))
        .filter((r) => r.cb?.checked && r.id)
        .map((r) => r.id);
      await game.settings.set(MODULE_ID, "bulkPresets", { ...(opt("bulkPresets") ?? {}), [name.trim()]: ids });
      fill();
      select.value = name.trim();
    }),
    mk(loc("CT.Bulk.Delete"), "fa-solid fa-trash", async () => {
      if (!select.value) return;
      const all = { ...(opt("bulkPresets") ?? {}) };
      delete all[select.value];
      await game.settings.set(MODULE_ID, "bulkPresets", all);
      fill();
    })
  );
  bar.append(presets);
  return bar;
}
