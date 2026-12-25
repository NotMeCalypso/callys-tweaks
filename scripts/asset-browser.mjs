import { MODULE_ID, IMG_EXTS, opt, optSafe, loc, esc, FP, nameFrom } from "./common.mjs";
import { syncButton, createActorFromPath, expressScenes } from "./express.mjs";

let instance = null;
let AssetBrowser = null;

export function initAssetBrowser() {
  game.settings.register(MODULE_ID, "assetBrowser", {
    name: "CT.Settings.AssetBrowser.Name",
    hint: "CT.Settings.AssetBrowser.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "assetFolders", {
    scope: "client", config: false, type: Object, default: { actor: [], scene: [] }
  });

  const button = (app, kind) => {
    const el = app.element;
    if (!(el instanceof HTMLElement)) return;
    syncButton(el, "assets", optSafe("assetBrowser"), "fa-solid fa-images", loc("CT.Asset.Open"), () => openAssetBrowser(kind));
  };
  Hooks.on("renderActorDirectory", (app) => button(app, "actor"));
  Hooks.on("renderSceneDirectory", (app) => button(app, "scene"));

  // Dragging an asset onto the canvas creates an actor and places its token.
  Hooks.on("dropCanvasData", (cnv, data) => {
    if (data?.type !== "ct-asset" || !optSafe("assetBrowser")) return;
    if (data.kind !== "actor") {
      ui.notifications.info(loc("CT.Asset.SceneOnCanvas"));
      return false;
    }
    if (!getDocumentClass("Actor").canUserCreate(game.user)) {
      ui.notifications.warn(loc("CT.Asset.NoPermission"));
      return false;
    }
    createActorFromPath({ url: data.path, name: data.name }, { x: data.x, y: data.y }).catch((err) => {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(loc("CT.Express.Failed"));
    });
    return false;
  });
}

export function openAssetBrowser(tab) {
  AssetBrowser ??= buildClass();
  instance ??= new AssetBrowser();
  if (tab) instance.tab = tab;
  instance.render({ force: true });
}

const getFolders = () => foundry.utils.deepClone(opt("assetFolders") ?? { actor: [], scene: [] });

async function indexFolder(path, depth = 0) {
  const out = [];
  let res;
  try { res = await FP().browse("data", path, { extensions: IMG_EXTS }); } catch (_) { return out; }
  for (const f of res?.files ?? []) out.push({ path: f, name: nameFrom(f) });
  if (depth < 3) for (const d of res?.dirs ?? []) out.push(...(await indexFolder(d, depth + 1)));
  return out;
}

function buildClass() {
  const { ApplicationV2 } = foundry.applications.api;
  return class AssetBrowserApp extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "ct-asset-browser",
      classes: ["ct-asset-browser"],
      window: { title: "CT.Asset.Title", icon: "fa-solid fa-images", resizable: true },
      position: { width: 760, height: 620 }
    };

    tab = "actor";
    filter = "";
    cache = {};

    async _renderHTML() {
      const kind = this.tab;
      const folders = getFolders()[kind] ?? [];
      const root = document.createElement("div");
      root.className = "ct-ab";

      // tabs
      const tabs = document.createElement("div");
      tabs.className = "ct-ab-tabs";
      for (const [k, label] of [["actor", "CT.Asset.Actors"], ["scene", "CT.Asset.Scenes"]]) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = loc(label);
        b.classList.toggle("active", k === kind);
        b.addEventListener("click", () => { this.tab = k; this.render(); });
        tabs.append(b);
      }
      root.append(tabs);

      // folders
      const bar = document.createElement("div");
      bar.className = "ct-ab-folders";
      for (const f of folders) {
        const chip = document.createElement("span");
        chip.className = "ct-ab-chip";
        const t = document.createElement("span");
        t.textContent = f;
        const x = document.createElement("a");
        x.innerHTML = '<i class="fa-solid fa-xmark"></i>';
        x.addEventListener("click", async () => {
          const all = getFolders();
          all[kind] = (all[kind] ?? []).filter((p) => p !== f);
          await game.settings.set(MODULE_ID, "assetFolders", all);
          delete this.cache[kind];
          this.render();
        });
        chip.append(t, x);
        bar.append(chip);
      }
      const add = document.createElement("button");
      add.type = "button";
      add.innerHTML = `<i class="fa-solid fa-folder-plus"></i> ${esc(loc("CT.Asset.AddFolder"))}`;
      add.addEventListener("click", () => {
        const Picker = FP();
        new Picker({
          type: "folder",
          callback: async (path) => {
            const all = getFolders();
            all[kind] ??= [];
            if (!all[kind].includes(path)) all[kind].push(path);
            await game.settings.set(MODULE_ID, "assetFolders", all);
            delete this.cache[kind];
            this.render();
          }
        }).render({ force: true });
      });
      const refresh = document.createElement("button");
      refresh.type = "button";
      refresh.innerHTML = `<i class="fa-solid fa-rotate"></i> ${esc(loc("CT.Asset.Refresh"))}`;
      refresh.addEventListener("click", () => { delete this.cache[kind]; this.render(); });
      const search = document.createElement("input");
      search.type = "search";
      search.placeholder = loc("CT.Asset.Search");
      search.value = this.filter;
      bar.append(add, refresh, search);
      root.append(bar);

      // grid
      const grid = document.createElement("div");
      grid.className = "ct-ab-grid";
      if (!folders.length) {
        grid.innerHTML = `<p class="ct-ab-empty">${esc(loc("CT.Asset.NoFolders"))}</p>`;
      } else {
        if (!this.cache[kind]) {
          const found = [];
          for (const f of folders) found.push(...(await indexFolder(f)));
          const seen = new Set();
          this.cache[kind] = found.filter((a) => !seen.has(a.path) && seen.add(a.path));
        }
        for (const a of this.cache[kind]) {
          const fig = document.createElement("figure");
          fig.draggable = true;
          fig.dataset.name = a.name.toLowerCase();
          fig.title = a.name;
          const img = document.createElement("img");
          img.src = a.path;
          img.loading = "lazy";
          img.decoding = "async";
          img.draggable = false;
          const cap = document.createElement("figcaption");
          cap.textContent = a.name;
          fig.append(img, cap);
          fig.addEventListener("dragstart", (ev) => {
            ev.dataTransfer.setData("application/x-ct-asset", "1");
            ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "ct-asset", kind, path: a.path, name: a.name }));
            ev.dataTransfer.effectAllowed = "copy";
          });
          fig.addEventListener("dblclick", () => {
            const run = kind === "actor"
              ? createActorFromPath({ url: a.path, name: a.name })
              : expressScenes([{ url: a.path, name: a.name }], null);
            run.catch((err) => {
              console.error(`${MODULE_ID} |`, err);
              ui.notifications.error(loc("CT.Express.Failed"));
            });
          });
          grid.append(fig);
        }
        if (!this.cache[kind].length) grid.innerHTML = `<p class="ct-ab-empty">${esc(loc("CT.Asset.Empty"))}</p>`;
      }
      const applyFilter = () => {
        const q = this.filter.trim().toLowerCase();
        for (const fig of grid.querySelectorAll("figure")) fig.hidden = !!q && !fig.dataset.name.includes(q);
      };
      search.addEventListener("input", () => { this.filter = search.value; applyFilter(); });
      applyFilter();
      root.append(grid);

      const hint = document.createElement("p");
      hint.className = "ct-ab-hint";
      hint.textContent = loc(kind === "actor" ? "CT.Asset.HintActors" : "CT.Asset.HintScenes");
      root.append(hint);
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }
  };
}
