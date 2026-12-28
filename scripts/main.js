import { initGmTab, readyGmTab } from "./gm-tab/index.mjs";
import { initExpress } from "./express.mjs";
import { initAssetBrowser } from "./asset-browser.mjs";
import { initBulkSelect } from "./bulk-select.mjs";
import { initItemPortraits } from "./item-portraits.mjs";
import { initCharacterSelection, readyCharacterSelection } from "./character-selection/index.mjs";

const MODULE_ID = "callys-tweaks";
const KEEP_ACTIONS = new Set(["close", "minimize", "maximize", "toggleControls", "copyUuid"]);
let openMenu = null;
let escaping = false;
let escapeTimer = null;

const opt = (key) => game.settings.get(MODULE_ID, key);

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "headerMenu", {
    name: "CT.Settings.HeaderMenu.Name",
    hint: "CT.Settings.HeaderMenu.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "scope", {
    name: "CT.Settings.Scope.Name",
    hint: "CT.Settings.Scope.Hint",
    scope: "client",
    config: true,
    type: String,
    default: "sheets",
    choices: {
      sheets: "CT.Settings.Scope.Sheets",
      all: "CT.Settings.Scope.All"
    }
  });
  game.settings.register(MODULE_ID, "pinButton", {
    name: "CT.Settings.PinButton.Name",
    hint: "CT.Settings.PinButton.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });

  for (const [label, fn] of [
    ["GM tab", initGmTab],
    ["express", initExpress],
    ["asset browser", initAssetBrowser],
    ["bulk select", initBulkSelect],
    ["item portraits", initItemPortraits],
    ["character selection", initCharacterSelection]
  ]) {
    try {
      fn();
    } catch (err) {
      console.error(`${MODULE_ID} | ${label} setup failed`, err);
    }
  }
});

Hooks.on("renderApplication", (app) => process(app));
Hooks.on("renderApplicationV2", (app) => process(app));

Hooks.once("ready", () => {
  console.log(`${MODULE_ID} | ready`);

  // Remember that Escape is being handled so pinned windows can refuse to close.
  window.addEventListener(
    "keydown",
    (ev) => {
      if (ev.key !== "Escape") return;
      escaping = true;
      clearTimeout(escapeTimer);
      escapeTimer = setTimeout(() => (escaping = false), 150);
    },
    true
  );

  // Fallback: catch windows even if a render hook does not reach us.
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const n of m.addedNodes) {
        if (n.nodeType === 1 && n.matches?.(".application, .app")) {
          setTimeout(() => {
            const app = foundry.applications?.instances?.get(n.id) ?? ui.windows?.[n.dataset?.appid];
            if (app) process(app);
          }, 50);
        }
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  readyGmTab().catch((err) => console.error(`${MODULE_ID} | GM tab failed`, err));
  readyCharacterSelection().catch((err) => console.error(`${MODULE_ID} | character selection failed`, err));
});

function process(app) {
  try {
    const root = app.element?.[0] ?? app.element;
    if (!(root instanceof HTMLElement)) return;
    const header =
      root.querySelector(":scope > .window-header") ?? root.querySelector(".window-header");
    if (!header) return;
    if (opt("pinButton")) addPin(app, header);
    if (opt("headerMenu") && inScope(app)) {
      collapse(app, root, header);
      placeIdButton(header);
    }
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
  }
}

/* ---------- Pin button ---------- */

function addPin(app, header) {
  let pin = header.querySelector(":scope > .ct-pin");
  if (!pin) {
    pin = document.createElement("a");
    pin.className = "ct-pin";
    pin.setAttribute("role", "button");
    pin.tabIndex = 0;
    pin.innerHTML = '<i class="fa-solid fa-thumbtack"></i>';
    header.prepend(pin);

    // A pinned window refuses to close when the close comes from the Escape key.
    if (!app._ctCloseWrapped) {
      app._ctCloseWrapped = true;
      const origClose = app.close;
      app.close = function (options, ...rest) {
        if (app._ctPinned && (escaping || options?.closeKey)) return Promise.resolve(app);
        return origClose.call(app, options, ...rest);
      };
    }

    const toggle = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      app._ctPinned = !app._ctPinned;
      updatePin(app, pin);
    };
    pin.addEventListener("click", toggle);
    pin.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") toggle(ev);
    });
  }
  updatePin(app, pin);
}

function updatePin(app, pin) {
  const on = !!app._ctPinned;
  pin.classList.toggle("ct-pinned", on);
  pin.dataset.tooltip = game.i18n.localize(on ? "CT.Unpin" : "CT.Pin");
  pin.setAttribute("aria-pressed", String(on));
}

/* ---------- Header menu ---------- */

function inScope(app) {
  if (opt("scope") === "all") return true;
  const doc = app.document ?? app.object;
  return ["Actor", "Item"].includes(doc?.documentName);
}

function isV2(app) {
  const V2 = foundry.applications?.api?.ApplicationV2;
  return !!V2 && app instanceof V2;
}

function collect(header, v2) {
  const list = v2
    ? header.querySelectorAll("button, a")
    : header.querySelectorAll("a.header-button");
  return [...list].filter(
    (b) =>
      !b.closest(".controls-dropdown, .ct-menu") &&
      !b.classList.contains("ct-pin") &&
      !b.classList.contains("ct-toggle") &&
      !b.classList.contains("close") &&
      !b.classList.contains("document-id-link") &&
      !b.classList.contains("fa-passport") &&
      !b.querySelector(".fa-passport") &&
      !KEEP_ACTIONS.has(b.dataset.action)
  );
}

// Keep the document ID (passport) button right next to the three dots.
function placeIdButton(header) {
  const id = [...header.querySelectorAll("[data-action='copyUuid'], .document-id-link")].find(
    (el) => !el.closest(".controls-dropdown")
  );
  const anchor =
    header.querySelector("[data-action='toggleControls']") ?? header.querySelector(".ct-toggle");
  if (id && anchor && anchor.nextElementSibling !== id) anchor.after(id);
}

function localize(s) {
  return s && game.i18n.has(s) ? game.i18n.localize(s) : s;
}

function labelOf(b) {
  return (
    b.textContent.trim() ||
    localize(b.getAttribute("aria-label")) ||
    localize(b.dataset.tooltip) ||
    localize(b.title) ||
    ""
  );
}

function iconOf(b) {
  const i = b.querySelector("i");
  if (i) return i.className;
  return [...b.classList].filter((c) => /^fa/.test(c)).join(" ");
}

function collapse(app, root, header) {
  const dropdown = root.querySelector(".controls-dropdown");
  const v2 = isV2(app) || !!dropdown;
  const buttons = collect(header, v2);

  // Foundry v13+ windows: put the buttons into the built-in three-dots menu.
  if (dropdown) {
    dropdown.querySelectorAll(".ct-item").forEach((el) => el.remove());
    for (const b of buttons) {
      b.classList.add("ct-hidden");
      const li = document.createElement("li");
      li.className = "header-control ct-item";
      li.innerHTML = `<button type="button" class="control"><i class="control-icon fa-fw ${iconOf(b)}"></i><span class="control-label"></span></button>`;
      li.querySelector(".control-label").textContent = labelOf(b);
      li.addEventListener("click", () => {
        b.click();
        setTimeout(() => {
          const visible = dropdown.checkVisibility?.() ?? dropdown.offsetParent !== null;
          if (visible) root.querySelector("[data-action='toggleControls']")?.click();
        }, 0);
      });
      dropdown.append(li);
    }
    return;
  }

  // Other windows: add a three-dots button and a menu styled like the built-in one.
  let toggle = header.querySelector(".ct-toggle");
  if (!buttons.length) {
    toggle?.remove();
    return;
  }
  buttons.forEach((b) => b.classList.add("ct-hidden"));
  if (!toggle) {
    toggle = document.createElement("a");
    toggle.className = "header-button control ct-toggle";
    toggle.setAttribute("role", "button");
    toggle.tabIndex = 0;
    toggle.dataset.tooltip = game.i18n.localize("CT.More");
    toggle.innerHTML = '<i class="fa-solid fa-ellipsis-vertical"></i>';
    const close = header.querySelector("a.close, [data-action='close']");
    if (close) close.before(toggle);
    else header.append(toggle);
    const open = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const current = collect(header, v2);
      current.forEach((b) => b.classList.add("ct-hidden"));
      showMenu(toggle, current);
    };
    toggle.addEventListener("click", open);
    toggle.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") open(ev);
    });
  }
}

function showMenu(anchor, buttons) {
  const wasOpen = openMenu?.anchor === anchor;
  closeMenu();
  if (wasOpen) return;

  const menu = document.createElement("ul");
  menu.className = "ct-menu";
  for (const b of buttons) {
    const li = document.createElement("li");
    li.innerHTML = `<i class="${iconOf(b)}"></i><span></span>`;
    li.querySelector("span").textContent = labelOf(b);
    li.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeMenu();
      b.click();
    });
    menu.append(li);
  }
  document.body.append(menu);

  const r = anchor.getBoundingClientRect();
  menu.style.top = `${Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 4)}px`;
  menu.style.right = `${Math.max(4, window.innerWidth - r.right)}px`;

  const onDown = (ev) => {
    if (!menu.contains(ev.target) && !anchor.contains(ev.target)) closeMenu();
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") closeMenu();
  };
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("keydown", onKey, true);
  openMenu = { menu, anchor, onDown, onKey };
}

function closeMenu() {
  if (!openMenu) return;
  openMenu.menu.remove();
  document.removeEventListener("pointerdown", openMenu.onDown, true);
  document.removeEventListener("keydown", openMenu.onKey, true);
  openMenu = null;
}
