import { MODULE_ID } from "./constants.mjs";

const features = new Map();

export const loc = (s) => (typeof s === "string" && s ? game.i18n.localize(s) : "");
export const settingKey = (featureId, key) => `f_${String(featureId).replace(/[^a-zA-Z0-9]/g, "_")}_${key}`;

/**
 * Register a feature (a plug-in unit). Call during the "gmTab.init" hook.
 * def: { id, label, description?, icon?, defaultEnabled?, settings?, render? | subtabs?, onShow?, onReady?, renderConfig? }
 */
export function registerFeature(def) {
  if (!def?.id || typeof def.id !== "string") {
    console.error(`${MODULE_ID} | registerFeature requires a string id`);
    return null;
  }
  if (features.has(def.id)) {
    console.warn(`${MODULE_ID} | feature "${def.id}" is already registered`);
    return null;
  }
  const feature = {
    icon: "fa-solid fa-puzzle-piece",
    label: def.id,
    description: "",
    defaultEnabled: true,
    settings: {},
    ...def
  };
  features.set(feature.id, feature);

  game.settings.register(MODULE_ID, settingKey(feature.id, "enabled"), {
    scope: "world",
    config: false,
    type: Boolean,
    default: feature.defaultEnabled,
    onChange: () => Hooks.callAll("gmTab.layoutChanged")
  });

  for (const [key, s] of Object.entries(feature.settings)) {
    game.settings.register(MODULE_ID, settingKey(feature.id, key), {
      name: s.name ?? key,
      hint: s.hint ?? "",
      scope: s.scope ?? "world",
      config: false,
      type: s.type ?? String,
      default: s.default,
      ...(s.choices ? { choices: s.choices } : {}),
      ...(s.range ? { range: s.range } : {}),
      onChange: (value) => {
        try { s.onChange?.(value); } catch (err) { console.error(err); }
        Hooks.callAll("gmTab.featureChanged", feature.id, key, value);
      }
    });
  }
  return feature;
}

export const getFeatures = () => [...features.values()];
export const getFeature = (id) => features.get(id);
export const isFeatureEnabled = (id) => !!game.settings.get(MODULE_ID, settingKey(id, "enabled"));
export const getSetting = (featureId, key) => game.settings.get(MODULE_ID, settingKey(featureId, key));
export const setSetting = (featureId, key, value) => game.settings.set(MODULE_ID, settingKey(featureId, key), value);
