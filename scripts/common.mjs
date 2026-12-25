export const MODULE_ID = "callys-tweaks";
export const IMG_EXT = /\.(png|jpe?g|webp|avif|gif|svg|bmp)$/i;
export const IMG_EXTS = [".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg", ".bmp"];

export const opt = (key) => game.settings.get(MODULE_ID, key);
export const optSafe = (key) => {
  try { return game.settings.get(MODULE_ID, key); } catch (_) { return false; }
};
export const loc = (key) => game.i18n.localize(key);
export const fmt = (key, data) => game.i18n.format(key, data);
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const FP = () => foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;

export function nameFrom(s) {
  let base = String(s).split(/[?#]/)[0].split("/").pop() ?? "";
  try { base = decodeURIComponent(base); } catch (_) { /* keep as is */ }
  base = base.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return base || loc("CT.Express.Untitled");
}
