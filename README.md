# Cally's Tweaks

Small quality-of-life tweaks for Foundry VTT (v14). Each tweak has its own on/off setting.

- **Header menu:** extra buttons in a window's title bar (for example buttons added by other modules). The close button and the document ID button stay in the header, with the document ID button placed next to the three dots are moved into the three-dots menu. On Foundry v13+ they appear in the built-in menu; on other windows a matching menu is added.
- **Pin button:** a pin on the left side of every window header. Pinned windows stay open when you press Escape.
- **Actor and scene express:** drag an image onto the Actors or Scenes tab to create an actor (you choose its type) or a scene from it.
- **Bulk scene import:** an "Import folder" button in the Scenes tab turns every image in a folder into a scene.
- **Asset browser:** an "Assets" button in the Actors and Scenes tabs; browse image folders and drag images to create actors, place tokens, replace actor images or create scenes.
- **Item portraits:** drag images onto item sheet portraits; Tokenizer on click when supported.
- **Module management toolbar:** select all / invert, shift-click ranges and presets in the Manage Modules window.
- **Character selection (off by default):** the GM offers characters, players browse and choose, ownership is assigned automatically; themed windows.
- **GM tab (off by default):** a GM tab in the right sidebar with an HTML wrapper, scene journals, clocks & counters, bundling of other sidebar tabs and a plug-in API.

## Install

In Foundry, open **Add-on Modules > Install Module** and paste the manifest URL:

`https://github.com/NotMeCalypso/callys-tweaks/releases/latest/download/module.json`

## Usage

Enable the module in your world, then adjust the tweaks under **Configure Settings > Module Settings** (client side). Reopen windows after changing a setting.

- Click the three dots in a window header and pick an entry to run that button.
- Click the pin on the left of a window header. While pinned, Escape closes your other windows but leaves that one open. Click again to unpin. Pins last until the window is closed.

## GM tab

Switch it on under Module Settings (needs a reload), then open **Configure GM Tab** for placement, bundled Foundry tabs, subtab order and per-feature settings.

Do not run it together with the standalone GM Tab module; if both are active the built-in one stays off. Plug-in modules that declare the standalone `gm-tab` module as a requirement still need that module.

### Writing a plug-in
Register a feature during the `gmTab.init` hook:

```js
Hooks.once("gmTab.init", (api) => {
  api.registerFeature({
    id: "my-feature",              // unique
    label: "My Feature",           // text or lang key
    description: "Optional text shown in the settings window.",
    icon: "fa-solid fa-star",
    defaultEnabled: true,
    settings: {
      greeting: { name: "Greeting", type: String, default: "Hello" }
      // supports Boolean, Number (+ range), String, choices, filePicker, scope, hidden
    },
    async render(container, ctx) {
      container.textContent = api.getSetting("my-feature", "greeting");
    },
    onReady(api) {},
    renderConfig(slot, ctx) {}
  });
});
```

A feature can instead provide `subtabs()` returning `[{ id, label, icon, sig, render }]`. API: `registerFeature`, `getFeatures`, `isFeatureEnabled`, `getSetting`, `setSetting`, `open(subtabId?)`, `invalidate(subtabId)`, `openConfig()`; also available as `game.modules.get("callys-tweaks").api.gmTab`. Hooks: `gmTab.init`, `gmTab.ready`, `gmTab.layoutChanged`, `gmTab.featureChanged`.

See `FEATURES.md` and `CHANGELOG.md`.
