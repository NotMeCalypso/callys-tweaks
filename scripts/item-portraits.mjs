import { MODULE_ID, opt, optSafe, loc } from "./common.mjs";
import { readDrop, resolve } from "./express.mjs";

const SELECTOR = "img[data-edit='img'], img[data-action='editImage'], img.profile-img, img.item-portrait";

export function initItemPortraits() {
  game.settings.register(MODULE_ID, "itemPortraits", {
    name: "CT.Settings.ItemPortraits.Name",
    hint: "CT.Settings.ItemPortraits.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  const handler = (app) => {
    try { decorate(app); } catch (err) { console.error(`${MODULE_ID} |`, err); }
  };
  Hooks.on("renderApplicationV2", handler);
  Hooks.on("renderApplication", handler);
}

/** Tokenizer's item function, when the installed version offers one. */
function tokenizer() {
  for (const id of ["vtta-tokenizer", "tokenizer"]) {
    const mod = game.modules.get(id);
    const api = mod?.active ? mod.api : null;
    const fn = api?.tokenizeItem ?? api?.tokenizeDocument;
    if (typeof fn === "function") return (doc) => fn.call(api, doc);
  }
  return null;
}

function decorate(app) {
  if (!optSafe("itemPortraits")) return;
  const doc = app.document ?? app.object;
  if (doc?.documentName !== "Item") return;
  const root = app.element?.[0] ?? app.element;
  if (!(root instanceof HTMLElement)) return;

  for (const img of root.querySelectorAll(SELECTOR)) {
    if (img.dataset.ctPortrait) continue;
    img.dataset.ctPortrait = "1";

    // Click: open Tokenizer when it can handle items, otherwise leave the sheet's own behaviour.
    img.addEventListener("click", (ev) => {
      const open = tokenizer();
      if (!open || !doc.isOwner) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      open(doc);
    }, true);

    // Drop: set the portrait from a dragged image.
    img.addEventListener("dragover", (ev) => {
      const types = [...(ev.dataTransfer?.types ?? [])];
      if (doc.isOwner && (types.includes("Files") || types.includes("text/uri-list") || types.includes("application/x-ct-asset"))) {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "copy";
      }
    }, true);
    img.addEventListener("drop", (ev) => {
      if (!doc.isOwner) return;
      const { items, asset } = readDrop(ev.dataTransfer);
      const item = asset ? { url: asset.path, name: asset.name } : items[0];
      if (!item) return;
      ev.preventDefault();
      ev.stopPropagation();
      resolve(item)
        .then((path) => doc.update({ img: path }))
        .catch((err) => {
          console.error(`${MODULE_ID} |`, err);
          ui.notifications.error(loc("CT.Express.Failed"));
        });
    }, true);
  }
}
