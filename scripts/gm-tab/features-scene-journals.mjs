import { getSetting, loc } from "./registry.mjs";
import { h, icon } from "./dom.mjs";

const FEATURE = "scene-journals";
const selectedPage = new Map(); // journal id -> page id

const TE = () => foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;

function getScene() {
  return getSetting(FEATURE, "source") === "active" ? game.scenes.active : game.scenes.viewed;
}

async function pageHTML(page) {
  switch (page.type) {
    case "text": {
      let html = page.text?.content ?? "";
      if (page.text?.format === 2) {
        const md = page.text.markdown ?? "";
        html = globalThis.showdown ? new showdown.Converter().makeHtml(md) : `<pre>${foundry.utils.escapeHTML?.(md) ?? md}</pre>`;
      }
      return TE().enrichHTML(html, { secrets: page.isOwner, relativeTo: page });
    }
    case "image":
      return `<figure><img src="${page.src ?? ""}" alt="${foundry.utils.escapeHTML?.(page.name) ?? ""}">${page.image?.caption ? `<figcaption>${foundry.utils.escapeHTML?.(page.image.caption) ?? page.image.caption}</figcaption>` : ""}</figure>`;
    case "video":
      return page.src ? `<video controls src="${page.src}"></video>` : "";
    default:
      return `<p class="gm-tab-empty">${loc("GMTAB.SceneJournals.OpenPageToView")}</p>`;
  }
}

const sheetOpen = (doc, opts = {}) => doc?.sheet?.render({ force: true, ...opts });

function button(iconCls, tip, onclick, extra = {}) {
  return h("button", { type: "button", "data-tooltip": tip, "aria-label": tip, onclick, ...extra }, icon(iconCls));
}

async function showToPlayers(journal) {
  try {
    await journal.show("text", false);
    ui.notifications.info(game.i18n.format("GMTAB.SceneJournals.Shown", { name: journal.name }));
  } catch (err) {
    console.warn(err);
    ui.notifications.warn(loc("GMTAB.SceneJournals.ShowFailed"));
  }
}

function journalPicker(scene, journal) {
  const sel = h("select", {
    class: "gm-tab-journal-select",
    onchange: async (ev) => {
      const id = ev.target.value || null;
      await scene.update({ journal: id, journalEntryPage: null });
    }
  }, h("option", { value: "" }, loc("GMTAB.SceneJournals.None")),
    [...game.journal.contents].sort((a, b) => a.name.localeCompare(b.name))
      .map((j) => h("option", { value: j.id, selected: j.id === journal?.id }, j.name)));
  return sel;
}

async function renderJournal(container) {
  container.classList.add("gm-tab-scene-journals");
  const scene = getScene();
  if (!scene) {
    container.append(h("p", { class: "gm-tab-empty" }, loc("GMTAB.SceneJournals.NoScene")));
    return;
  }
  const journal = scene.journal;

  container.append(h("div", { class: "gm-tab-sj-head" },
    icon("fa-solid fa-map"), h("strong", {}, scene.name)));

  if (!journal) {
    container.append(
      h("p", { class: "gm-tab-empty" }, loc("GMTAB.SceneJournals.NoJournal")),
      h("div", { class: "gm-tab-sj-toolbar" },
        journalPicker(scene, null),
        button("fa-solid fa-plus", loc("GMTAB.SceneJournals.Create"), async () => {
          const je = await getDocumentClass("JournalEntry").create({ name: `${scene.name} – ${loc("GMTAB.SceneJournals.Notes")}` });
          if (je) await scene.update({ journal: je.id });
        }))
    );
    return;
  }

  const pages = journal.pages.contents.slice().sort((a, b) => a.sort - b.sort);
  let pageId = selectedPage.get(journal.id);
  if (!pages.some((p) => p.id === pageId)) pageId = pages.some((p) => p.id === scene.journalEntryPage) ? scene.journalEntryPage : pages[0]?.id;
  const page = pages.find((p) => p.id === pageId) ?? null;
  const content = h("div", { class: "gm-tab-sj-content journal-page-content" });

  const draw = async (p) => {
    content.innerHTML = p ? await pageHTML(p) : `<p class="gm-tab-empty">${loc("GMTAB.SceneJournals.NoPages")}</p>`;
  };

  container.append(
    h("div", { class: "gm-tab-sj-toolbar" },
      h("span", { class: "gm-tab-sj-title" }, journal.name),
      button("fa-solid fa-up-right-from-square", loc("GMTAB.SceneJournals.OpenJournal"), () => sheetOpen(journal, page ? { pageId: page.id } : {})),
      button("fa-solid fa-pen-to-square", loc("GMTAB.SceneJournals.EditPage"), () => sheetOpen(page), { disabled: !page }),
      button("fa-solid fa-file-circle-plus", loc("GMTAB.SceneJournals.AddPage"), () => getDocumentClass("JournalEntryPage").createDialog({}, { parent: journal })),
      button("fa-solid fa-eye", loc("GMTAB.SceneJournals.ShowPlayers"), () => showToPlayers(journal))
    ),
    h("div", { class: "gm-tab-sj-toolbar" },
      h("select", {
        class: "gm-tab-page-select", disabled: !pages.length,
        onchange: async (ev) => { selectedPage.set(journal.id, ev.target.value); await draw(journal.pages.get(ev.target.value)); }
      }, pages.map((p) => h("option", { value: p.id, selected: p.id === pageId }, p.name))),
      journalPicker(scene, journal)
    ),
    content
  );

  content.addEventListener("click", async (ev) => {
    const link = ev.target.closest?.("a.content-link[data-uuid]");
    if (!link) return;
    ev.preventDefault();
    ev.stopPropagation();
    const doc = await fromUuid(link.dataset.uuid);
    if (!doc) return;
    if (doc.documentName === "JournalEntryPage") doc.parent?.sheet?.render({ force: true, pageId: doc.id });
    else sheetOpen(doc);
  });

  await draw(page);
}

export const sceneJournals = {
  id: FEATURE,
  label: "GMTAB.SceneJournals.Label",
  description: "GMTAB.SceneJournals.Description",
  icon: "fa-solid fa-book-open",
  defaultEnabled: true,
  settings: {
    source: {
      name: "GMTAB.SceneJournals.Source",
      hint: "GMTAB.SceneJournals.SourceHint",
      type: String,
      default: "viewed",
      choices: {
        viewed: "GMTAB.SceneJournals.SourceViewed",
        active: "GMTAB.SceneJournals.SourceActive"
      }
    }
  },
  render: renderJournal,
  onReady(api) {
    const inv = () => api.invalidate(FEATURE);
    for (const hook of ["canvasReady", "updateScene", "createJournalEntry", "updateJournalEntry", "deleteJournalEntry",
      "createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage"]) Hooks.on(hook, inv);
  }
};
