import {
  MODULE_ID,
  CHANNEL,
  THEMES,
  getConfig,
  getSession,
  startSession,
  concludeSession,
  cancelSession,
  onSocket,
  handlers
} from "./state.mjs";
import { ConfigApp, GMApp, PlayerApp, openApp, closeApp, refreshApps } from "./apps.mjs";
import { syncButton } from "../express.mjs";

const STANDALONE_ID = "character-selection";
const run = { active: false };
let wasActive = false;

/** Register settings. Called from the host module's init hook. */
export function initCharacterSelection() {
  game.settings.register(MODULE_ID, "characterSelection", {
    name: "CT.Settings.CharSel.Name",
    hint: "CT.Settings.CharSel.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "charselMigrated", { scope: "world", config: false, type: Boolean, default: false });

  game.settings.register(MODULE_ID, "charselTheme", {
    name: "CHARSEL.Settings.ThemeName",
    hint: "CHARSEL.Settings.ThemeHint",
    scope: "world",
    config: true,
    type: String,
    default: "default",
    choices: Object.fromEntries(THEMES.map((id) => [id, `CHARSEL.Theme.${id}`])),
    onChange: () => { if (run.active) refreshApps(); }
  });
  game.settings.register(MODULE_ID, "charselConfig", {
    scope: "world",
    config: false,
    type: Object,
    default: { characters: [] },
    onChange: () => { if (run.active) refreshApps(); }
  });
  game.settings.register(MODULE_ID, "charselSession", {
    scope: "world",
    config: false,
    type: Object,
    default: { active: false, selections: {}, originals: {} },
    onChange: () => { if (run.active) onSessionChange(); }
  });
}

/** Start the feature. Called from the host module's ready hook. */
export async function readyCharacterSelection() {
  if (!game.settings.get(MODULE_ID, "characterSelection")) return;
  if (game.modules.get(STANDALONE_ID)?.active) {
    if (game.user.isGM) ui.notifications.warn(game.i18n.localize("CT.CharSel.StandaloneActive"));
    return;
  }
  run.active = true;
  if (game.user.isGM) await migrateFromStandalone();

  game.socket.on(CHANNEL, onSocket);
  handlers.created = (data) => {
    closeApp(PlayerApp);
    ui.notifications.info(game.i18n.format("CHARSEL.New.Created", { name: data.name }));
  };
  handlers.reopen = (data) => {
    if (game.user.isGM || !getSession().active) return;
    if (data.userIds && !data.userIds.includes(game.user.id)) return;
    openApp(PlayerApp);
  };
  wasActive = getSession().active;
  if (wasActive) openApp(game.user.isGM ? GMApp : PlayerApp);

  const mod = game.modules.get(MODULE_ID);
  mod.api = {
    ...(mod.api ?? {}),
    characterSelection: {
      openConfig: () => openApp(ConfigApp),
      openSelection: () => openApp(game.user.isGM ? GMApp : PlayerApp),
      startSession,
      concludeSession,
      cancelSession
    }
  };
  ui.actors?.render?.();
}

/** One-time copy of the standalone module's world settings. */
async function migrateFromStandalone() {
  if (game.settings.get(MODULE_ID, "charselMigrated")) return;
  try {
    const docs = [...game.settings.storage.get("world")];
    const map = { theme: "charselTheme", config: "charselConfig", session: "charselSession" };
    for (const [oldKey, newKey] of Object.entries(map)) {
      const old = docs.find((d) => d.key === `${STANDALONE_ID}.${oldKey}`);
      if (!old || docs.some((d) => d.key === `${MODULE_ID}.${newKey}`)) continue;
      try { await game.settings.set(MODULE_ID, newKey, JSON.parse(old.value)); }
      catch (err) { console.warn(`${MODULE_ID} | could not copy "${oldKey}"`, err); }
    }
    await game.settings.set(MODULE_ID, "charselMigrated", true);
  } catch (err) {
    console.error(`${MODULE_ID} | character selection migration failed`, err);
  }
}

/** Runs on every client whenever the session setting changes. */
function onSessionChange() {
  const active = getSession().active;

  if (active && !wasActive) {
    if (game.user.isGM) {
      closeApp(ConfigApp);
      openApp(GMApp);
    } else {
      openApp(PlayerApp);
    }
  } else if (!active && wasActive) {
    if (game.user.isGM) {
      closeApp(GMApp);
    } else {
      closeApp(PlayerApp);
      // Close sheets of candidates the player no longer has access to.
      for (const { actorId } of getConfig().characters) {
        const actor = game.actors.get(actorId);
        if (actor?.sheet?.rendered && !actor.testUserPermission(game.user, "OBSERVER")) {
          actor.sheet.close();
        }
      }
      ui.notifications.info(game.i18n.localize("CHARSEL.Notify.Ended"));
    }
  }

  wasActive = active;
  refreshApps();
}

/** Entry point in the Actors sidebar tab. */
Hooks.on("renderActorDirectory", (app) => {
  const el = app.element;
  if (!(el instanceof HTMLElement)) return;
  syncButton(el, "charsel", run.active, "fa-solid fa-users", game.i18n.localize("CHARSEL.Button"), () => {
    const active = getSession().active;
    if (game.user.isGM) {
      openApp(active ? GMApp : ConfigApp);
    } else if (active) {
      openApp(PlayerApp);
    } else {
      ui.notifications.info(game.i18n.localize("CHARSEL.Notify.NotActive"));
    }
  });
});
