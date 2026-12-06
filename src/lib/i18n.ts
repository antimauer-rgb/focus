/**
 * Minimal inline i18n: every UI string is written as L("polski", "English").
 * Polish is the default; the store keeps `current` in sync with settings.language.
 */
export type Lang = "pl" | "en";

let current: Lang = "pl";

export const setLang = (l: Lang) => {
  current = l;
  document.documentElement.lang = l;
  try {
    localStorage.setItem("focus.lang", l); // shared with the desktop island window
  } catch {
    /* ignore */
  }
};

export const getLang = () => current;

export const L = (pl: string, en: string) => (current === "en" ? en : pl);

/** Polish plural helper: 1 gracz, 2 graczy… */
export const plural = (n: number, one: string, few: string, many: string) => {
  if (n === 1) return one;
  const d = n % 10;
  const t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
};
