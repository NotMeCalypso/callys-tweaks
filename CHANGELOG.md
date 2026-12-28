# Changelog

## 1.7.0
- Character selection: new **New Character** button for players, enabled by the GM (in setup, or live in the control window). Automatically creates the actor, gives the player ownership, sets others' access (default Observer) and assigns it as their character; the name prompt defaults to "<player>'s character"
- A selection can now start with no characters on offer when new characters are allowed
- Character selection: the GM can show the selection window again to all players, or to one player, if it was closed by accident

## 1.6.0
- New optional feature: **Character selection**, merged in from the standalone Character Selection module (v0.3.3). Off by default; switch it on in the module settings (needs a reload)
  - Includes setup, control and player windows, the seven themes and bundled fonts
  - Settings from the standalone module are copied over once when the feature is first switched on
  - If the standalone module is still active, the built-in one stays off and the GM gets a warning

## 1.5.1
- Fixed: scenes created from images (scene express, bulk import, asset browser) now get their background image; Foundry v14 stores it on the scene level

## 1.5.0
- Merged in four small modules as optional features, each with its own on/off setting:
  - **Bulk scene import:** import a folder of images as scenes from a button in the Scenes tab
  - **Asset browser:** browse image folders and drag images to create actors and tokens, replace actor images or create scenes
  - **Item portraits:** drag images onto item sheet portraits; Tokenizer on click when supported
  - **Module management toolbar:** select all, deselect all, invert, shift-click ranges and presets

## 1.4.0
- New: **Actor express** and **Scene express**. Drag an image onto the Actors tab or the Scenes tab to create an actor or scene from it; for actors you choose the actor type after dropping
- Each has its own on/off setting, plus a setting for the upload folder

## 1.3.0
- New optional feature: **GM tab**, merged in from the standalone GM Tab module (v0.3.3). Off by default; switch it on in the module settings (needs a reload)
  - Includes the HTML wrapper, scene journals, clocks & counters, sidebar tab bundling and the plug-in API
  - Data from the standalone module is copied over once when the feature is first switched on
  - If the standalone GM Tab module is still active, the built-in one stays off and the GM gets a warning
- Foundry v14 is now the minimum and verified version; older versions are no longer supported

## 1.2.2
- The document ID (passport) button is now placed right next to the three dots

## 1.2.1
- Fixed: pinned windows now stay open when Escape is pressed
- The document ID (passport) button stays in the header instead of moving into the menu

## 1.2.0
- Fixed: the pin button now shows on the left of window headers, outside the menu
- Fixed: header buttons are now moved into the built-in three-dots menu on Foundry v13+ windows
- Menu on other windows restyled to match the built-in menu
- New setting to switch the header menu on or off
- Windows are now also picked up if a render hook does not reach the module

## 1.1.0
- Module renamed to Cally's Tweaks (id `callys-tweaks`)
- New: pin button on the left of every window header; pinned windows stay open when pressing Escape
- New setting to show or hide the pin button

## 1.0.0
- Initial release as Header Button Menu
- Three-dots header menu for actor and item sheets
