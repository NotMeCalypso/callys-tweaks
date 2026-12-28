# Features

Current version: 1.7.0

Requires Foundry VTT v14.

## Header menu (setting: Header menu)
- Moves extra title-bar buttons into the three-dots menu at the right of the header
- Foundry v13+ windows: entries are added to the built-in menu, so they look like the rest of it
- Other windows: a three-dots button and a matching dark menu are added next to the close button
- Entries keep the original icon and label; choosing one runs the original button
- Works with buttons added by other modules
- Close button and the document ID (passport) button always stay in the header, never in the menu; the document ID button is placed right next to the three dots
- Setting to apply to actor and item sheets only (default) or all windows

## Pin button (setting: Pin button)
- Pin button on the left side of the header of any window, outside the menu
- Pinned windows stay open when Escape is pressed; other windows still close as usual
- If only pinned windows are open, Escape does nothing
- Click again to unpin; pin state lasts until the window is closed
- Pin icon highlights while pinned; keyboard accessible

## Actor express (setting: Actor express)
- Drag one or more images onto the Actors tab to create actors from them
- After dropping, a small window asks for the actor type (the last type used is preselected); with a single image you can also edit the name
- Image becomes the portrait and, optionally, the prototype token image
- Dropping onto a folder in the list puts the new actors in that folder
- Images from your computer are uploaded to a data folder (setting: Express upload folder, default an "express" folder in the world folder); images dragged from web pages are downloaded and stored the same way, or linked if the site blocks downloading
- Names come from the file name

## Scene express (setting: Scene express)
- Drag one or more images onto the Scenes tab to create scenes automatically, sized to the image with no padding
- Same upload, folder drop and naming behaviour as actor express

## Bulk scene import (setting: Bulk scene import button)
- "Import folder" button in the Scenes tab header: pick a folder in Foundry's file picker and every image in it becomes a scene
- The scenes go into a new scene folder named after the picked folder, after a confirmation
- Scenes are sized to their image, like scene express

## Asset browser (setting: Asset browser)
- "Assets" button in the Actors and Scenes tab headers opens a browser with an Actors and a Scenes tab
- Pick one or more image folders per tab with the file picker (subfolders are included); thumbnails, search and refresh
- Drag an image onto the canvas to create an actor (you choose the type) and place its token
- Drag an image onto the Actors tab to create an actor, or onto an actor in the list to replace its image; drag onto the Scenes tab to create a scene
- Double-click an image to create an actor or scene without dragging
- Images are used as they are, with no token frames added

## Item portraits (setting: Item portraits)
- Item sheet portraits accept images dragged onto them (files, links or asset browser images), like actor portraits
- Clicking an item portrait opens Tokenizer when the installed Tokenizer offers an item function; otherwise the sheet keeps its normal behaviour

## Module management toolbar (setting: Module management toolbar)
- Toolbar in the Manage Modules window: select all, deselect all and invert (visible modules only)
- Shift-click range selection of modules
- Saved presets: save the current set of ticked modules under a name, apply or delete it later

## Character selection (setting: Character selection, off by default)
Ported from the standalone Character Selection module (v0.3.3). World setting; needs a reload.
- "Character Selection" button in the Actors tab header
- GM setup window: choose which actors are offered (drag from the sidebar or pick from a list) and write a short description for each; save, or save and start in one click
- GM control window during a selection: every player and the character they currently hold; conclude (assigns ownership and each player's assigned character) or cancel; setup is locked while a selection runs
- Player window: browse the offered characters, open their sheets, select or undo; taken characters show who chose them and two players cannot hold the same one
- Themes for all players: Default, Fantasy, Sci-Fi, Cyberpunk, Fighting Game, JRPG, Retro 8-bit, with bundled open-licensed fonts (see `fonts/README.md`)
- **New Character (GM enables it):** a setup option, also switchable live in the control window. Players then get a New Character button
  - A prompt asks for a name; leaving it empty (or pressing Enter on an empty field) names it "<player>'s character"; Enter confirms
  - The GM's connected client creates the actor (type chosen in setup), makes it owned by that player, sets everyone else's access (default Observer, configurable) and assigns it as the player's character
  - The prompt and the player's selection window close when it is done; each player can create one character per selection
  - A selection can start with no characters on offer when new characters are allowed; players then see only a large New Character button
- **Bring the window back:** the control window has a "Show window to all players" button and a per-player button to reopen the selection window for someone who closed it
- Uses module sockets so a connected GM processes player choices
- If the standalone module is also active, the built-in one stays off and the GM is warned; the standalone module's settings are copied over once

## GM tab (setting: GM tab, off by default)
Ported from the standalone GM Tab module (v0.3.3). A GM tab in the right-hand sidebar, GM only; player-facing parts (the tracker display) work for everyone. Switching it on or off needs a reload and is a world setting.
- Settings window "Configure GM Tab" (under Module Settings): placement, bundled Foundry tabs, subtab order and one section per feature, each with its own on/off switch
- Plug-in API so other modules can add subtabs (see README)
- If the standalone GM Tab module is also active, the built-in one stays off and the GM is warned
- Data from the standalone module (trackers, layout, wrappers) is copied over once when the feature is first switched on

### Core
- Subtab buttons are icon-only; names appear on hover.
- Adds a **GM tab** to the right-hand sidebar (GM only).
- **Placement:** put the tab at the top, at the end, or after any Foundry sidebar tab.
- **Bundle Foundry tabs:** pick any native sidebar tab (Scenes, Actors, Items, Journal, a system's own GM/system tab, …) and it is moved under the GM tab as a subtab; its original button is hidden.
- **Subtab ordering:** drag rows or use the arrows to reorder plug-in subtabs and bundled Foundry tabs together.
- **Feature toggles:** every feature can be switched on or off.
- **Per-feature settings:** each feature (including those from plug-in modules) gets its own section in the GM Tab settings window.
- **Plug-in API:** other modules register features through the `gmTab.init` hook (see README).

### Built-in features
#### HTML Wrapper
- Add any number of wrapper subtabs, each with its own name, icon and HTML file (chosen with Foundry's file picker; external URLs also work if the site allows framing).
- Pages stay loaded while you switch subtabs.
- Reload and open-in-browser-tab buttons.
- Optional sandbox mode for wrapped pages.

#### Scene Journals
- Shows the journal linked to the current scene (viewed scene or active scene – selectable).
- Page selector with rendered text (HTML and Markdown), image and video pages; enriched content links open their documents.
- Actions: open journal, edit page, add page, show to players.
- Link a different journal to the scene, unlink it, or create a new journal for the scene.
- Updates automatically when the scene, journal or pages change.

#### Clocks & Counters
Create as many trackers as you need; reorder them with the arrows, edit them with the gear button, and post any of them to chat as a card that shows the tracker's visual (clock, bar, ring, pips, progress boxes, dice, tug track), not just the number. Threshold and tug-of-war announcements use the same card.
- **Clocks** (Blades in the Dark style): 2–24 segments; click a segment or use +/− to fill; reset.
- **Counters** with a minimum, maximum, step and a choice of display: percentage bar, percentage ring, x / total, pips, number only, or countdown (remaining).
- **Dice pools** with three configurable modes:
  - *Usage die* (breakage die): a die chain (default d4–d12) with a roll rule (triggers on ≤ or ≥ a threshold); the die steps down (diminishing) or up (increasing) along the chain, down to depleted. Roll, manual step and reset buttons.
  - *Dice pool*: roll every die; each die meeting the rule is removed (diminishing) or adds a die up to a maximum (increasing).
  - *Escalation counter*: advance by a step each round up to a cap.
- **Progress tracks** (Ironsworn style): ten boxes of four ticks, ranks from troublesome to epic (or a custom ticks-per-mark value), mark/unmark, and a progress roll (2d10 against the filled boxes: strong hit, weak hit or miss, with matches noted).
- **Tug of war:** two named sides with their own colors, configurable steps to win, push buttons, and a chat announcement when a side wins.
- **Threshold triggers:** on any tracker, post a chat message when its value reaches (or falls to) a number you choose, one rule per line (for example `6: The ritual completes`).
- **Linked trackers:** choose when a link fires (every time the tracker increases, on any change, or only when it completes) and what it does to the other tracker (advance by one, reset or complete). Links can chain.
- **Player display:** mark trackers as visible and players see them in a small draggable, collapsible panel on their screen (read-only, GM notes hidden). The GM can preview it on their own screen.
- **Per-scene trackers:** assign a tracker to a scene so it only appears (in the player display, and optionally in the GM list) while that scene is being viewed; a list filter switches between all trackers and the current scene's.
- Settings: player display on/off, GM preview, visibility of dice pool rolls, who sees trackers posted to chat, and delete confirmation.

## General
- Every feature can be switched on or off in the module settings (client side)
- English language file
