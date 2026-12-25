import { MODULE_ID, STANDALONE_ID } from "./constants.mjs";
import { state } from "./state.mjs";
import { registerFeature, getFeatures, getFeature, isFeatureEnabled, getSetting, setSetting, settingKey } from "./registry.mjs";
import { registerCoreSettings } from "./settings.mjs";
import { GMTabConfig } from "./config-app.mjs";
import * as layout from "./layout.mjs";
import { htmlWrapper } from "./features-html-wrapper.mjs";
import { sceneJournals } from "./features-scene-journals.mjs";
import { clocksCounters } from "./features-trackers.mjs";

const standaloneActive = () => !!game.modules.get(STANDALONE_ID)?.active;

/** Register settings and features. Called from the host module's init hook. */
export function initGmTab() {
  game.settings.register(MODULE_ID, "gmTab", {
    name: "CT.Settings.GmTab.Name",
    hint: "CT.Settings.GmTab.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "gmtabMigrated", { scope: "world", config: false, type: Boolean, default: false });
  registerCoreSettings(GMTabConfig);

  const mod = game.modules.get(MODULE_ID);
  const api = {
    version: mod.version,
    registerFeature, getFeatures, getFeature, isFeatureEnabled, getSetting, setSetting, settingKey,
    open: layout.open,
    invalidate: layout.invalidate,
    refresh: layout.refresh,
    openConfig: () => new GMTabConfig().render({ force: true })
  };
  state.api = api;
  mod.api = { ...(mod.api ?? {}), gmTab: api };

  registerFeature(htmlWrapper);
  registerFeature(sceneJournals);
  registerFeature(clocksCounters);

  // Plug-in modules register their features here (not while the standalone module is doing the same job).
  if (!standaloneActive()) Hooks.callAll("gmTab.init", api);
}

/** Start the feature. Called from the host module's ready hook. */
export async function readyGmTab() {
  if (!game.settings.get(MODULE_ID, "gmTab")) return;
  if (standaloneActive()) {
    if (game.user.isGM) ui.notifications.warn(game.i18n.localize("CT.GmTab.StandaloneActive"));
    return;
  }
  state.active = true;
  if (game.user.isGM) await migrateFromStandalone();
  const api = state.api;
  for (const f of getFeatures()) {
    try { f.onReady?.(api); } catch (err) { console.error(`${MODULE_ID} | onReady of "${f.id}" failed`, err); }
  }
  Hooks.callAll("gmTab.ready", api);
  if (game.user.isGM) layout.apply();
}

/** One-time copy of the standalone GM Tab module's world data (trackers, layout, wrappers). */
async function migrateFromStandalone() {
  if (game.settings.get(MODULE_ID, "gmtabMigrated")) return;
  try {
    const store = game.settings.storage.get("world");
    const docs = [...store];
    for (const doc of docs) {
      if (!doc.key?.startsWith(`${STANDALONE_ID}.`)) continue;
      const key = doc.key.slice(STANDALONE_ID.length + 1);
      if (!game.settings.settings.has(`${MODULE_ID}.${key}`)) continue;
      if (docs.some((d) => d.key === `${MODULE_ID}.${key}`)) continue;
      try { await game.settings.set(MODULE_ID, key, JSON.parse(doc.value)); }
      catch (err) { console.warn(`${MODULE_ID} | could not copy "${key}"`, err); }
    }
    await game.settings.set(MODULE_ID, "gmtabMigrated", true);
  } catch (err) {
    console.error(`${MODULE_ID} | migration failed`, err);
  }
}

Hooks.on("renderSidebar", () => { if (state.active && game.ready) layout.scheduleApply(); });
Hooks.on("gmTab.layoutChanged", () => { if (state.active) layout.scheduleApply(); });
Hooks.on("gmTab.featureChanged", (featureId) => { if (state.active) layout.onFeatureChanged(featureId); });
