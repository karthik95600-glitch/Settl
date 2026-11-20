// Appearance preference, kept in this browser. "system" follows the device setting.
export type ThemePref = "dark" | "light" | "system";
const KEY = "settl:theme";

export function getThemePref(): ThemePref {
  try { const v = localStorage.getItem(KEY); if (v === "dark" || v === "light" || v === "system") return v; } catch { /* ignore */ }
  return "dark";
}

export function applyTheme(pref: ThemePref) {
  const light = pref === "light" || (pref === "system" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
}

export function setThemePref(pref: ThemePref) {
  try { localStorage.setItem(KEY, pref); } catch { /* ignore */ }
  applyTheme(pref);
}

export function initTheme() {
  applyTheme(getThemePref());
  window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => { if (getThemePref() === "system") applyTheme("system"); });
}
