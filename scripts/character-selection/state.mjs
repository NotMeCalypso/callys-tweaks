export const MODULE_ID = "callys-tweaks";
export const CHANNEL = `module.${MODULE_ID}`;

/** Hooks the feature's entry module attaches to socket messages (avoids a circular import). */
export const handlers = {};

/** Local guard against double-clicking "New Character". */
export const pending = { create: false };

/** Available visual themes. "default" leaves Foundry's own styling untouched. */
export const THEMES = ["default", "fantasy", "scifi", "cyberpunk", "fighting", "jrpg", "retro"];

export function getTheme() {
  const theme = game.settings.get(MODULE_ID, "charselTheme");
  return THEMES.includes(theme) ? theme : "default";
}

const defaultSession = () => ({ active: false, selections: {}, originals: {}, created: {} });

/* -------------------------------------------- */
/*  Settings access                              */
/* -------------------------------------------- */

/** @returns {{characters: {actorId: string, description: string}[]}} */
export function getConfig() {
  const value = foundry.utils.deepClone(game.settings.get(MODULE_ID, "charselConfig") ?? {});
  value.characters ??= [];
  value.allowNew ??= false;
  value.newType ??= "";
  value.newOwnership ??= CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
  return value;
}

export function saveConfig(config) {
  return game.settings.set(MODULE_ID, "charselConfig", config);
}

/** @returns {{active: boolean, selections: Record<string,string>, originals: Record<string,number>}} */
export function getSession() {
  const value = foundry.utils.deepClone(game.settings.get(MODULE_ID, "charselSession") ?? {});
  return { ...defaultSession(), ...value };
}

function saveSession(session) {
  return game.settings.set(MODULE_ID, "charselSession", session);
}

/* -------------------------------------------- */
/*  GM actions                                   */
/* -------------------------------------------- */

/** Start a selection session: make candidates viewable by everyone, then open the screen for players. */
export async function startSession() {
  if (!game.user.isGM) return;
  const config = getConfig();
  const actors = config.characters.map((c) => game.actors.get(c.actorId)).filter(Boolean);
  if (!actors.length && !config.allowNew) {
    ui.notifications.warn(game.i18n.localize("CHARSEL.Notify.NoCharacters"));
    return;
  }

  // Players need Observer access to open the sheets of candidates.
  // Remember the original default level so it can be restored afterwards.
  const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const originals = {};
  for (const actor of actors) {
    const current = actor.ownership?.default ?? 0;
    if (current < OBSERVER) {
      originals[actor.id] = current;
      await actor.update({ ownership: { default: OBSERVER } });
    }
  }

  // The session setting is written only after actors are updated, so players
  // already have access to the actors when their window opens.
  await saveSession({ active: true, selections: {}, originals, created: {} });
}

/** Conclude: restore permissions, give ownership to choosers, assign characters, end session. */
export async function concludeSession() {
  if (!game.user.isGM) return;
  const session = getSession();
  if (!session.active) return;

  const { OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const updates = new Map();
  const entry = (id) => {
    if (!updates.has(id)) updates.set(id, { _id: id, ownership: {} });
    return updates.get(id);
  };

  for (const [actorId, level] of Object.entries(session.originals)) {
    if (game.actors.has(actorId)) entry(actorId).ownership.default = level;
  }

  const assigned = [];
  for (const [userId, actorId] of Object.entries(session.selections)) {
    if (!game.users.has(userId) || !game.actors.has(actorId)) continue;
    entry(actorId).ownership[userId] = OWNER;
    assigned.push([userId, actorId]);
  }

  if (updates.size) await CONFIG.Actor.documentClass.updateDocuments([...updates.values()]);
  for (const [userId, actorId] of assigned) {
    await game.users.get(userId).update({ character: actorId });
  }

  await saveSession(defaultSession());
  ui.notifications.info(game.i18n.localize("CHARSEL.Notify.Concluded"));
}

/** Cancel: restore permissions and end the session without assigning anything. */
export async function cancelSession() {
  if (!game.user.isGM) return;
  const session = getSession();
  if (!session.active) return;

  const updates = [];
  for (const [actorId, level] of Object.entries(session.originals)) {
    if (game.actors.has(actorId)) updates.push({ _id: actorId, ownership: { default: level } });
  }
  if (updates.length) await CONFIG.Actor.documentClass.updateDocuments(updates);
  await saveSession(defaultSession());
}

/* -------------------------------------------- */
/*  Player -> GM requests (via socket)           */
/* -------------------------------------------- */

/** Called by a player. `actorId = null` clears their selection. */
export function requestSelection(actorId) {
  if (!game.users.activeGM) {
    ui.notifications.error(game.i18n.localize("CHARSEL.Notify.NoGM"));
    return;
  }
  game.socket.emit(CHANNEL, { type: "select", userId: game.user.id, actorId: actorId ?? null });
}

let queue = Promise.resolve();

const fail = (userId, reason) => game.socket.emit(CHANNEL, { type: "failed", userId, reason });

const FAIL_TEXT = {
  already: "CHARSEL.Notify.AlreadyCreated",
  notAllowed: "CHARSEL.Notify.NotAllowed",
  error: "CHARSEL.Notify.CreateFailed"
};

/** Called by a player. An empty name falls back to "<player>'s character". */
export function requestCreate(name) {
  if (!game.users.activeGM) {
    ui.notifications.error(game.i18n.localize("CHARSEL.Notify.NoGM"));
    return;
  }
  pending.create = true;
  setTimeout(() => (pending.create = false), 8000);
  game.socket.emit(CHANNEL, { type: "create", userId: game.user.id, name: name ?? "" });
}

/** GM: show the player window again. `userIds = null` means all players. */
export function reopenForPlayers(userIds = null) {
  game.socket.emit(CHANNEL, { type: "reopen", userIds });
}

export function onSocket(data) {
  if (!data?.type) return;
  switch (data.type) {
    case "rejected":
      if (data.userId === game.user.id) {
        ui.notifications.warn(game.i18n.localize("CHARSEL.Notify.Taken"));
      }
      return;
    case "failed":
      if (data.userId === game.user.id) {
        pending.create = false;
        ui.notifications.warn(game.i18n.localize(FAIL_TEXT[data.reason] ?? FAIL_TEXT.error));
      }
      return;
    case "created":
      if (data.userId === game.user.id) {
        pending.create = false;
        handlers.created?.(data);
      }
      return;
    case "reopen":
      handlers.reopen?.(data);
      return;
    case "select":
      if (game.user.isActiveGM) {
        // Serialize requests so two players can't grab the same character at once.
        queue = queue.then(() => processSelect(data)).catch((err) => console.error(MODULE_ID, err));
      }
      return;
    case "create":
      if (game.user.isActiveGM) {
        queue = queue.then(() => processCreate(data)).catch((err) => console.error(MODULE_ID, err));
      }
      return;
  }
}

async function processSelect({ userId, actorId }) {
  const session = getSession();
  const user = game.users.get(userId);
  if (!session.active || !user || user.isGM) return;

  if (actorId) {
    if (session.created?.[userId]) {
      fail(userId, "already");
      return;
    }
    const allowed = getConfig().characters.some((c) => c.actorId === actorId);
    if (!allowed || !game.actors.has(actorId)) return;
    const takenByOther = Object.entries(session.selections).some(
      ([uid, aid]) => aid === actorId && uid !== userId
    );
    if (takenByOther) {
      game.socket.emit(CHANNEL, { type: "rejected", userId });
      return;
    }
    session.selections[userId] = actorId;
  } else {
    delete session.selections[userId];
  }
  await saveSession(session);
}

/** Create a character for a player: name, ownership, assigned character, all in one go. */
async function processCreate({ userId, name }) {
  const config = getConfig();
  const user = game.users.get(userId);
  const session = getSession();
  if (!session.active || !config.allowNew || !user || user.isGM) return fail(userId, "notAllowed");
  if (session.created?.[userId]) return fail(userId, "already");

  try {
    const { OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const types = (game.documentTypes?.Actor ?? []).filter((t) => t !== CONST.BASE_DOCUMENT_TYPE);
    const type = types.includes(config.newType) ? config.newType : (types.includes("character") ? "character" : types[0] ?? CONST.BASE_DOCUMENT_TYPE);
    const finalName = String(name ?? "").trim() || game.i18n.format("CHARSEL.New.DefaultName", { name: user.name });

    const actor = await getDocumentClass("Actor").create({
      name: finalName,
      type,
      ownership: { default: Number(config.newOwnership), [userId]: OWNER },
      prototypeToken: { name: finalName, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }
    });
    if (!actor) return fail(userId, "error");
    await user.update({ character: actor.id });

    const latest = getSession();
    delete latest.selections[userId];
    latest.created = { ...(latest.created ?? {}), [userId]: actor.id };
    await saveSession(latest);

    game.socket.emit(CHANNEL, { type: "created", userId, actorId: actor.id, name: actor.name });
  } catch (err) {
    console.error(MODULE_ID, err);
    fail(userId, "error");
  }
}
