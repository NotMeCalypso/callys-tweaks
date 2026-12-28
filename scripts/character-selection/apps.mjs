import {
  MODULE_ID,
  THEMES,
  getTheme,
  getConfig,
  saveConfig,
  getSession,
  startSession,
  concludeSession,
  cancelSession,
  requestSelection,
  requestCreate,
  reopenForPlayers,
  pending
} from "./state.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATE = (name) => `modules/${MODULE_ID}/templates/character-selection/${name}.hbs`;

/* -------------------------------------------- */
/*  Singleton helpers                            */
/* -------------------------------------------- */

const instances = new Map();

export function openApp(cls) {
  let app = instances.get(cls);
  if (!app) {
    app = new cls();
    instances.set(cls, app);
  }
  app.render({ force: true });
  return app;
}

export function closeApp(cls) {
  const app = instances.get(cls);
  if (app?.rendered) app.close();
}

export function refreshApps() {
  for (const app of instances.values()) {
    if (!app.rendered) continue;
    app.syncFromDom?.();
    app.render();
  }
}

function viewSheet(actorId) {
  game.actors.get(actorId)?.sheet?.render(true);
}

/** Put the current theme's classes on a window's root element. */
function applyTheme(app) {
  const el = app.element;
  if (!el) return;
  for (const cls of [...el.classList]) {
    if (cls.startsWith("cs-theme-")) el.classList.remove(cls);
  }
  const theme = getTheme();
  el.classList.toggle("cs-themed", theme !== "default");
  if (theme !== "default") el.classList.add(`cs-theme-${theme}`);
}

/** Options for the theme dropdown shown in GM windows. */
function themeContext() {
  const current = getTheme();
  return THEMES.map((id) => ({
    id,
    label: game.i18n.localize(`CHARSEL.Theme.${id}`),
    selected: id === current
  }));
}

function bindThemeSelect(app) {
  const select = app.element?.querySelector(".cs-theme-select");
  if (!select || select.dataset.bound) return;
  select.dataset.bound = "1";
  select.addEventListener("change", () => game.settings.set(MODULE_ID, "charselTheme", select.value));
}

/** Card data shared by the player and GM windows. */
function buildCards() {
  const { characters } = getConfig();
  const { selections, created } = getSession();
  const createdMine = !!created?.[game.user.id];
  const cards = [];
  for (const c of characters) {
    const actor = game.actors.get(c.actorId);
    if (!actor) continue;
    const holderId = Object.keys(selections).find((uid) => selections[uid] === c.actorId);
    const holder = holderId ? game.users.get(holderId) : null;
    cards.push({
      actorId: actor.id,
      name: actor.name,
      img: actor.img,
      description: c.description ?? "",
      mine: holderId === game.user.id,
      taken: !!holderId && holderId !== game.user.id,
      blocked: (!!holderId && holderId !== game.user.id) || createdMine,
      holderName: holder?.name ?? null
    });
  }
  return cards;
}

/* -------------------------------------------- */
/*  GM: configuration                            */
/* -------------------------------------------- */

export class ConfigApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "character-selection-config",
    classes: ["character-selection"],
    position: { width: 560, height: "auto" },
    window: { title: "CHARSEL.Config.Title", icon: "fa-solid fa-users", resizable: true },
    actions: {
      add: ConfigApp.#onAdd,
      remove: ConfigApp.#onRemove,
      save: ConfigApp.#onSave,
      start: ConfigApp.#onStart,
      openControl: ConfigApp.#onOpenControl
    }
  };

  static PARTS = { main: { template: TEMPLATE("config") } };

  /** In-memory working copy of the character list. */
  #entries = null;
  #options = null;

  async _prepareContext() {
    const cfg = getConfig();
    this.#entries ??= cfg.characters;
    this.#options ??= { allowNew: cfg.allowNew, newType: cfg.newType, newOwnership: cfg.newOwnership };
    const used = new Set(this.#entries.map((e) => e.actorId));

    const entries = this.#entries.map((e) => {
      const actor = game.actors.get(e.actorId);
      return {
        actorId: e.actorId,
        name: actor?.name ?? game.i18n.localize("CHARSEL.Config.Missing"),
        img: actor?.img ?? "icons/svg/mystery-man.svg",
        description: e.description ?? ""
      };
    });

    const available = game.actors.contents
      .filter((a) => !used.has(a.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => ({ id: a.id, label: `${a.name} (${a.type})` }));

    const types = (game.documentTypes?.Actor ?? []).filter((t) => t !== CONST.BASE_DOCUMENT_TYPE);
    if (!types.length) types.push(CONST.BASE_DOCUMENT_TYPE);
    const chosenType = types.includes(this.#options.newType) ? this.#options.newType : (types.includes("character") ? "character" : types[0]);
    const typeOptions = types.map((t) => ({
      id: t,
      label: CONFIG.Actor.typeLabels?.[t] ? game.i18n.localize(CONFIG.Actor.typeLabels[t]) : t,
      selected: t === chosenType
    }));
    const levels = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const ownershipOptions = [
      { value: levels.NONE, label: game.i18n.localize("CHARSEL.Config.Ownership.None") },
      { value: levels.LIMITED, label: game.i18n.localize("CHARSEL.Config.Ownership.Limited") },
      { value: levels.OBSERVER, label: game.i18n.localize("CHARSEL.Config.Ownership.Observer") }
    ].map((o) => ({ ...o, selected: o.value === Number(this.#options.newOwnership) }));

    return {
      active: getSession().active,
      entries,
      available,
      themes: themeContext(),
      allowNew: this.#options.allowNew,
      types: typeOptions,
      ownershipOptions
    };
  }

  _onRender() {
    applyTheme(this);
    bindThemeSelect(this);
    const zone = this.element.querySelector(".cs-config");
    if (!zone || zone.dataset.bound) return;
    zone.dataset.bound = "1";
    zone.addEventListener("dragover", (ev) => ev.preventDefault());
    zone.addEventListener("drop", (ev) => this.#onDrop(ev));
  }

  _onClose() {
    this.#entries = null;
    this.#options = null;
  }

  /** Copy textarea values into the working copy (called before any re-render). */
  syncFromDom() {
    if (!this.#entries || !this.element) return;
    for (const li of this.element.querySelectorAll(".cs-entry")) {
      const entry = this.#entries.find((e) => e.actorId === li.dataset.actorId);
      const field = li.querySelector("textarea");
      if (entry && field) entry.description = field.value;
    }
    if (this.#options) {
      const allow = this.element.querySelector(".cs-allow-new");
      const type = this.element.querySelector(".cs-new-type");
      const own = this.element.querySelector(".cs-new-ownership");
      if (allow) this.#options.allowNew = allow.checked;
      if (type) this.#options.newType = type.value;
      if (own) this.#options.newOwnership = Number(own.value);
    }
  }

  #addActor(actor) {
    if (!actor || this.#entries.some((e) => e.actorId === actor.id)) return;
    this.#entries.push({ actorId: actor.id, description: "" });
  }

  async #onDrop(event) {
    event.preventDefault();
    let data;
    try {
      data = JSON.parse(event.dataTransfer.getData("text/plain"));
    } catch {
      return;
    }
    if (data?.type !== "Actor" || !data.uuid) return;
    const actor = await fromUuid(data.uuid);
    if (!actor) return;
    if (actor.pack || !game.actors.has(actor.id)) {
      ui.notifications.warn(game.i18n.localize("CHARSEL.Notify.ImportFirst"));
      return;
    }
    this.syncFromDom();
    this.#addActor(actor);
    this.render();
  }

  static #onAdd() {
    this.syncFromDom();
    const select = this.element.querySelector(".cs-add-select");
    this.#addActor(game.actors.get(select?.value));
    this.render();
  }

  static #onRemove(event, target) {
    this.syncFromDom();
    const id = target.dataset.actorId;
    this.#entries = this.#entries.filter((e) => e.actorId !== id);
    this.render();
  }

  async #save() {
    this.syncFromDom();
    const characters = this.#entries.map((e) => ({
      actorId: e.actorId,
      description: (e.description ?? "").trim()
    }));
    await saveConfig({
      characters,
      allowNew: !!this.#options?.allowNew,
      newType: this.#options?.newType ?? "",
      newOwnership: Number(this.#options?.newOwnership ?? CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER)
    });
  }

  static async #onSave() {
    await this.#save();
    ui.notifications.info(game.i18n.localize("CHARSEL.Notify.Saved"));
  }

  static async #onStart() {
    await this.#save();
    await startSession();
  }

  static #onOpenControl() {
    openApp(GMApp);
  }
}

/* -------------------------------------------- */
/*  GM: live control window                      */
/* -------------------------------------------- */

export class GMApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "character-selection-gm",
    classes: ["character-selection"],
    position: { width: 720, height: 640 },
    window: { title: "CHARSEL.GM.Title", icon: "fa-solid fa-users", resizable: true },
    actions: {
      viewSheet: GMApp.#onViewSheet,
      conclude: GMApp.#onConclude,
      cancel: GMApp.#onCancel,
      reopenAll: GMApp.#onReopenAll,
      reopenPlayer: GMApp.#onReopenPlayer
    }
  };

  static PARTS = { main: { template: TEMPLATE("gm") } };

  async _prepareContext() {
    const { selections, created } = getSession();
    const cards = buildCards();
    const players = game.users
      .filter((u) => !u.isGM)
      .map((u) => {
        const actor = game.actors.get(selections[u.id]);
        const made = game.actors.get(created?.[u.id]);
        const choice = made
          ? game.i18n.format("CHARSEL.GM.CreatedNew", { name: made.name })
          : actor?.name ?? null;
        return { userId: u.id, name: u.name, active: u.active, choice };
      });
    return { cards, players, themes: themeContext(), allowNew: getConfig().allowNew };
  }

  _onRender() {
    applyTheme(this);
    bindThemeSelect(this);
    // GM can allow or stop new characters while the selection is running.
    const box = this.element.querySelector(".cs-allow-new-live");
    if (box && !box.dataset.bound) {
      box.dataset.bound = "1";
      box.addEventListener("change", async () => {
        const config = getConfig();
        config.allowNew = box.checked;
        await saveConfig(config);
      });
    }
  }

  static #onViewSheet(event, target) {
    viewSheet(target.dataset.actorId);
  }

  static #onReopenAll() {
    reopenForPlayers(null);
    ui.notifications.info(game.i18n.localize("CHARSEL.GM.ReopenSent"));
  }

  static #onReopenPlayer(event, target) {
    reopenForPlayers([target.dataset.userId]);
    ui.notifications.info(game.i18n.localize("CHARSEL.GM.ReopenSent"));
  }

  static async #onConclude() {
    const { selections, created } = getSession();
    const waiting = game.users.filter((u) => !u.isGM && !selections[u.id] && !created?.[u.id]).map((u) => u.name);
    let content = `<p>${game.i18n.localize("CHARSEL.GM.ConcludeConfirm")}</p>`;
    if (waiting.length) {
      content += `<p><strong>${game.i18n.format("CHARSEL.GM.ConcludePending", {
        names: foundry.utils.escapeHTML(waiting.join(", "))
      })}</strong></p>`;
    }
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("CHARSEL.GM.Conclude") },
      content,
      yes: { default: true },
      rejectClose: false
    });
    if (ok) await concludeSession();
  }

  static async #onCancel() {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("CHARSEL.GM.Cancel") },
      content: `<p>${game.i18n.localize("CHARSEL.GM.CancelConfirm")}</p>`,
      rejectClose: false
    });
    if (ok) await cancelSession();
  }
}

/* -------------------------------------------- */
/*  Player window                                */
/* -------------------------------------------- */

export class PlayerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "character-selection-player",
    classes: ["character-selection"],
    position: { width: 720, height: 640 },
    window: { title: "CHARSEL.Player.Title", icon: "fa-solid fa-users", resizable: true },
    actions: {
      viewSheet: PlayerApp.#onViewSheet,
      select: PlayerApp.#onSelect,
      deselect: PlayerApp.#onDeselect,
      newCharacter: PlayerApp.#onNewCharacter
    }
  };

  static PARTS = { main: { template: TEMPLATE("player") } };

  async _prepareContext() {
    const cards = buildCards();
    const { allowNew } = getConfig();
    const made = game.actors.get(getSession().created?.[game.user.id]);
    return {
      cards,
      noCards: cards.length === 0,
      allowNew,
      canCreate: allowNew && !made,
      createdName: made?.name ?? null
    };
  }

  _onRender() {
    applyTheme(this);
  }

  static #onViewSheet(event, target) {
    viewSheet(target.dataset.actorId);
  }

  static #onSelect(event, target) {
    requestSelection(target.dataset.actorId);
  }

  static #onDeselect() {
    requestSelection(null);
  }

  static async #onNewCharacter() {
    if (pending.create) return;
    const fallback = game.i18n.format("CHARSEL.New.DefaultName", { name: game.user.name });
    const name = await foundry.applications.api.DialogV2.prompt({
      window: { title: game.i18n.localize("CHARSEL.New.Title"), icon: "fa-solid fa-user-plus" },
      content: `<div class="form-group"><label>${game.i18n.localize("CHARSEL.New.NameLabel")}</label><div class="form-fields"><input type="text" name="name" placeholder="${foundry.utils.escapeHTML(fallback)}" autocomplete="off" autofocus></div></div>`,
      ok: {
        label: game.i18n.localize("CHARSEL.New.Create"),
        icon: "fa-solid fa-check",
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object.name ?? ""
      },
      rejectClose: false,
      modal: true
    });
    if (name === null || name === undefined) return; // dialog dismissed
    requestCreate(String(name).trim());
  }
}
