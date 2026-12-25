import { MODULE_ID, IMG_EXT, IMG_EXTS, opt, optSafe, loc, fmt, esc, FP, nameFrom } from "./common.mjs";

/** Register settings and the sidebar hooks. Called from the host module's init hook. */
export function initExpress() {
  game.settings.register(MODULE_ID, "expressActors", {
    name: "CT.Settings.ExpressActors.Name",
    hint: "CT.Settings.ExpressActors.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "expressScenes", {
    name: "CT.Settings.ExpressScenes.Name",
    hint: "CT.Settings.ExpressScenes.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "bulkScenes", {
    name: "CT.Settings.BulkScenes.Name",
    hint: "CT.Settings.BulkScenes.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "expressFolder", {
    name: "CT.Settings.ExpressFolder.Name",
    hint: "CT.Settings.ExpressFolder.Hint",
    scope: "client", config: true, type: String, default: ""
  });
  game.settings.register(MODULE_ID, "expressFolderReady", { scope: "client", config: false, type: String, default: "" });
  game.settings.register(MODULE_ID, "expressLastType", { scope: "client", config: false, type: String, default: "" });

  Hooks.on("renderActorDirectory", (app) => attach(app, "actor"));
  Hooks.on("renderSceneDirectory", (app) => attach(app, "scene"));
}

/* ---------- directory buttons ---------- */

/** Add or remove a button in a directory header. */
export function syncButton(el, id, show, iconClass, label, onClick) {
  const existing = el.querySelector(`[data-ct-btn="${id}"]`);
  if (!show) return existing?.remove();
  if (existing) return;
  const bar = el.querySelector(".header-actions") ?? el.querySelector(".directory-header");
  if (!bar) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ct-dir-btn";
  b.dataset.ctBtn = id;
  b.innerHTML = `<i class="${esc(iconClass)}"></i> <span></span>`;
  b.querySelector("span").textContent = label;
  b.addEventListener("click", onClick);
  bar.append(b);
}

/* ---------- drop handling ---------- */

function attach(app, kind) {
  const el = app.element;
  if (!(el instanceof HTMLElement)) return;
  if (kind === "scene") {
    syncButton(el, "bulk", optSafe("bulkScenes") && canCreate("scene"), "fa-solid fa-folder-open", loc("CT.Bulk.Button"), () =>
      bulkImportScenes().catch((err) => {
        console.error(`${MODULE_ID} |`, err);
        ui.notifications.error(loc("CT.Express.Failed"));
      })
    );
  }
  if (el.dataset.ctExpress) return;
  el.dataset.ctExpress = kind;
  el.addEventListener("dragover", (ev) => onDragOver(ev, kind, el), true);
  el.addEventListener("dragleave", (ev) => {
    if (!el.contains(ev.relatedTarget)) el.classList.remove("ct-drop");
  }, true);
  el.addEventListener("drop", (ev) => onDrop(ev, kind, el), true);
}

function canCreate(kind) {
  return getDocumentClass(kind === "actor" ? "Actor" : "Scene").canUserCreate(game.user);
}

function expressOn(kind) {
  return optSafe(kind === "actor" ? "expressActors" : "expressScenes") && canCreate(kind);
}

function onDragOver(ev, kind, el) {
  const dt = ev.dataTransfer;
  if (!dt) return;
  const types = [...dt.types];
  let ok = false;
  if (types.includes("application/x-ct-asset")) {
    ok = optSafe("assetBrowser");
  } else if (expressOn(kind)) {
    if (types.includes("Files")) {
      const files = [...dt.items].filter((i) => i.kind === "file");
      ok = !files.length || files.some((i) => !i.type || i.type.startsWith("image/"));
    } else {
      ok = types.includes("text/uri-list");
    }
  }
  if (!ok) return;
  ev.preventDefault();
  dt.dropEffect = "copy";
  el.classList.add("ct-drop");
}

/**
 * Read what was dropped. Must run synchronously inside the drop event.
 * Returns the images found and, for the asset browser, its payload.
 */
export function readDrop(dt) {
  const items = [];
  let asset = null;
  if (dt.types.includes("application/x-ct-asset")) {
    try {
      const d = JSON.parse(dt.getData("text/plain"));
      if (d?.type === "ct-asset") asset = d;
    } catch (_) { /* ignore */ }
    return { items, asset };
  }
  const files = [...dt.files].filter((f) => f.type.startsWith("image/") || IMG_EXT.test(f.name));
  for (const file of files) items.push({ file, name: nameFrom(file.name) });
  if (!items.length) {
    const text = (dt.getData("text/uri-list") || dt.getData("text/plain") || "").trim();
    const first = text.split(/\r?\n/).find((l) => l && !l.startsWith("#"))?.trim();
    const html = dt.getData("text/html");
    const fromHtml = html?.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
    const url = first && !first.startsWith("{") && isImageUrl(first) ? first : fromHtml && isImageUrl(fromHtml) ? fromHtml : null;
    if (url) items.push({ url, name: nameFrom(url) });
  }
  return { items, asset };
}

function onDrop(ev, kind, el) {
  el.classList.remove("ct-drop");
  const dt = ev.dataTransfer;
  if (!dt) return;
  const { items, asset } = readDrop(dt);
  const folderId = ev.target.closest?.("[data-folder-id]")?.dataset.folderId ?? null;
  const fail = (err) => {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(loc("CT.Express.Failed"));
  };

  if (asset) {
    if (!optSafe("assetBrowser")) return;
    ev.preventDefault();
    ev.stopPropagation();
    const entryId = ev.target.closest?.("[data-entry-id]")?.dataset.entryId;
    if (kind === "actor" && entryId) {
      replaceActorImage(entryId, asset.path).catch(fail);
    } else if (canCreate(kind)) {
      const list = [{ url: asset.path, name: asset.name || nameFrom(asset.path) }];
      (kind === "actor" ? expressActors(list, folderId) : expressScenes(list, folderId)).catch(fail);
    }
    return;
  }

  if (!items.length || !expressOn(kind)) return; // not ours: leave it to Foundry
  ev.preventDefault();
  ev.stopPropagation();
  (kind === "actor" ? expressActors(items, folderId) : expressScenes(items, folderId)).catch(fail);
}

function isImageUrl(u) {
  try {
    const url = new URL(u, location.href);
    return IMG_EXT.test(url.pathname) || (url.protocol === "data:" && u.startsWith("data:image/"));
  } catch (_) {
    return IMG_EXT.test(u);
  }
}

async function replaceActorImage(id, path) {
  const actor = game.actors.get(id);
  if (!actor?.isOwner) return ui.notifications.warn(loc("CT.Asset.NoPermission"));
  await actor.update({ img: path });
  ui.notifications.info(fmt("CT.Asset.Replaced", { name: actor.name }));
}

/* ---------- files ---------- */

async function ensureFolder() {
  const folder =
    (opt("expressFolder") || "").trim().replace(/^\/+|\/+$/g, "") || `worlds/${game.world.id}/express`;
  if (opt("expressFolderReady") === folder) return folder;
  try { await FP().createDirectory("data", folder, { notify: false }); } catch (_) { /* probably exists already */ }
  await game.settings.set(MODULE_ID, "expressFolderReady", folder);
  return folder;
}

async function upload(file, name) {
  if (!game.user.can("FILES_UPLOAD")) throw new Error("no upload permission");
  const folder = await ensureFolder();
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? file.type.split("/")[1] ?? "png").toLowerCase();
  const base = name.replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "image";
  const stamp = Date.now().toString(36).slice(-4);
  const named = new File([file], `${base}_${stamp}.${ext}`, { type: file.type });
  const res = await FP().upload("data", folder, named, {}, { notify: false });
  if (!res?.path) {
    await game.settings.set(MODULE_ID, "expressFolderReady", "");
    throw new Error(res?.message ?? "upload failed");
  }
  return res.path;
}

/** Turn a dropped item into a path or URL Foundry can use. */
export async function resolve(item) {
  if (item.file) return upload(item.file, item.name);
  const url = item.url;
  if (url.startsWith("data:")) {
    const blob = await (await fetch(url)).blob();
    return upload(new File([blob], `${item.name}.${blob.type.split("/")[1] ?? "png"}`, { type: blob.type }), item.name);
  }
  const abs = new URL(url, location.href);
  if (abs.origin === location.origin) return decodeURIComponent(abs.pathname).replace(/^\//, "");
  try {
    const res = await fetch(abs.href);
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) throw new Error("not an image");
    return await upload(new File([blob], `${item.name}.${blob.type.split("/")[1] ?? "png"}`, { type: blob.type }), item.name);
  } catch (_) {
    return abs.href; // cross-origin download blocked: use the link itself
  }
}

function imageSize(src) {
  return new Promise((resolveSize) => {
    const img = new Image();
    img.onload = () => resolveSize({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolveSize(null);
    img.src = src;
  });
}

/* ---------- actors ---------- */

export function actorTypes() {
  const types = (game.documentTypes?.Actor ?? []).filter((t) => t !== CONST.BASE_DOCUMENT_TYPE);
  if (!types.length) types.push(CONST.BASE_DOCUMENT_TYPE);
  return types;
}

export async function expressActors(items, folderId) {
  const types = actorTypes();
  const preview = items[0].file ? URL.createObjectURL(items[0].file) : items[0].url;
  let choice;
  try {
    choice = await promptActor(types, items.length === 1 ? items[0].name : null, preview);
  } finally {
    if (items[0].file) URL.revokeObjectURL(preview);
  }
  if (!choice) return;
  await game.settings.set(MODULE_ID, "expressLastType", choice.type);

  const Actor = getDocumentClass("Actor");
  let count = 0;
  for (const item of items) {
    const path = await resolve(item);
    const name = items.length === 1 ? (choice.name?.trim() || item.name) : item.name;
    await Actor.create({
      name,
      type: choice.type,
      img: path,
      folder: folderId,
      prototypeToken: choice.token ? { name, texture: { src: path } } : { name }
    });
    count++;
  }
  ui.notifications.info(fmt("CT.Express.CreatedActors", { count }));
}

/** Create one actor from an image path (asset browser); optionally place its token at a canvas point. */
export async function createActorFromPath(item, point) {
  const choice = await promptActor(actorTypes(), item.name, item.url);
  if (!choice) return null;
  await game.settings.set(MODULE_ID, "expressLastType", choice.type);
  const name = choice.name?.trim() || item.name;
  const actor = await getDocumentClass("Actor").create({
    name,
    type: choice.type,
    img: item.url,
    prototypeToken: choice.token ? { name, texture: { src: item.url } } : { name }
  });
  if (actor && point && canvas.scene) {
    try {
      const p = canvas.grid.getTopLeftPoint(point);
      const td = await actor.getTokenDocument({ x: p.x, y: p.y });
      await canvas.scene.createEmbeddedDocuments("Token", [td.toObject()]);
    } catch (err) {
      console.warn(`${MODULE_ID} | could not place the token`, err);
    }
  }
  return actor;
}

function promptActor(types, defaultName, preview) {
  const last = opt("expressLastType");
  const label = (t) => {
    const key = CONFIG.Actor.typeLabels?.[t];
    return key ? loc(key) : t;
  };
  const options = types
    .map((t) => `<option value="${esc(t)}"${t === last ? " selected" : ""}>${esc(label(t))}</option>`)
    .join("");
  const content = `<div class="ct-express-dialog">
    ${preview ? `<img class="ct-express-preview" src="${esc(preview)}">` : ""}
    <div class="form-group"><label>${esc(loc("CT.Express.Type"))}</label><div class="form-fields"><select name="type">${options}</select></div></div>
    ${defaultName !== null ? `<div class="form-group"><label>${esc(loc("CT.Express.Name"))}</label><div class="form-fields"><input type="text" name="name" value="${esc(defaultName)}"></div></div>` : ""}
    <div class="form-group"><label>${esc(loc("CT.Express.Token"))}</label><div class="form-fields"><input type="checkbox" name="token" checked></div></div>
  </div>`;
  return foundry.applications.api.DialogV2.prompt({
    window: { title: loc("CT.Express.Title"), icon: "fa-solid fa-user-plus" },
    content,
    modal: true,
    rejectClose: false,
    ok: {
      label: loc("CT.Express.Create"),
      icon: "fa-solid fa-check",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    }
  });
}

/* ---------- scenes ---------- */

export async function expressScenes(items, folderId) {
  const Scene = getDocumentClass("Scene");
  let count = 0;
  for (const item of items) {
    const path = await resolve(item);
    const size = await imageSize(path);
    // Foundry v14 keeps the background image on the scene's level, not on the scene itself.
    const scene = await Scene.create({
      name: item.name,
      folder: folderId,
      padding: 0,
      levels: [{ name: item.name, background: { src: path } }],
      ...(size ? { width: size.width, height: size.height } : {})
    });
    if (scene) {
      const level = scene.levels?.contents?.[0];
      if (!level?.background?.src) {
        if (level) await level.update({ "background.src": path });
        else await scene.createEmbeddedDocuments("Level", [{ name: item.name, background: { src: path } }]);
      }
      if (!scene.thumb) {
        try {
          const t = await scene.createThumbnail({ img: path });
          if (t?.thumb) await scene.update({ thumb: t.thumb });
        } catch (err) {
          console.warn(`${MODULE_ID} | could not create a thumbnail`, err);
        }
      }
    }
    count++;
  }
  ui.notifications.info(fmt("CT.Express.CreatedScenes", { count }));
}

/** Pick a folder in Foundry's file picker and import every image in it as a scene. */
export async function bulkImportScenes() {
  const Picker = FP();
  new Picker({
    type: "folder",
    callback: async (path) => {
      try {
        const res = await Picker.browse("data", path, { extensions: IMG_EXTS });
        const files = (res?.files ?? []).filter((f) => IMG_EXT.test(f.split("?")[0]));
        if (!files.length) return ui.notifications.warn(loc("CT.Bulk.Empty"));
        let dirName = path.replace(/\/+$/, "").split("/").pop() || "Scenes";
        try { dirName = decodeURIComponent(dirName); } catch (_) { /* keep as is */ }
        const ok = await foundry.applications.api.DialogV2.confirm({
          window: { title: loc("CT.Bulk.Title") },
          content: `<p>${esc(fmt("CT.Bulk.Confirm", { count: files.length, folder: dirName }))}</p>`,
          rejectClose: false
        });
        if (!ok) return;
        const folder = await getDocumentClass("Folder").create({ name: dirName, type: "Scene" });
        await expressScenes(files.map((f) => ({ url: f, name: nameFrom(f) })), folder?.id ?? null);
      } catch (err) {
        console.error(`${MODULE_ID} |`, err);
        ui.notifications.error(loc("CT.Express.Failed"));
      }
    }
  }).render({ force: true });
}
