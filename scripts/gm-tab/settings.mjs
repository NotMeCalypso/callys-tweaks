import { MODULE_ID } from "./constants.mjs";

export function registerCoreSettings(ConfigApp) {
  const changed = () => Hooks.callAll("gmTab.layoutChanged");

  game.settings.registerMenu(MODULE_ID, "gmTabConfig", {
    name: "GMTAB.Settings.Menu.Name",
    label: "GMTAB.Settings.Menu.Label",
    hint: "GMTAB.Settings.Menu.Hint",
    icon: "fa-solid fa-user-shield",
    type: ConfigApp,
    restricted: true
  });

  // Where the GM tab sits in the sidebar tab list: "__start__", "__end__" or a Foundry tab id to sit after.
  game.settings.register(MODULE_ID, "placeAfter", { scope: "world", config: false, type: String, default: "__end__", onChange: changed });
  // Foundry sidebar tab ids bundled under the GM tab.
  game.settings.register(MODULE_ID, "bundled", { scope: "world", config: false, type: Array, default: [], onChange: changed });
  // Ordered subtab ids (plug-in subtabs and "native:<tab>" entries).
  game.settings.register(MODULE_ID, "order", { scope: "world", config: false, type: Array, default: [], onChange: changed });
  // Last subtab this client had open.
  game.settings.register(MODULE_ID, "lastSubtab", { scope: "client", config: false, type: String, default: "" });
}
