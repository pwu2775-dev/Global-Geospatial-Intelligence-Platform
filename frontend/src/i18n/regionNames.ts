/// <reference lib="es2021.intl" />

import type { Language } from "./types";

const displayNames = new Map<Language, Intl.DisplayNames>();

export function regionName(code: string | null | undefined, language: Language, original: string): string {
  if (language === "zh-CN" || !code || !/^[a-z]{2}$/i.test(code)) return original;
  let formatter = displayNames.get(language);
  if (!formatter) {
    formatter = new Intl.DisplayNames(language, { type: "region", fallback: "none" });
    displayNames.set(language, formatter);
  }
  return formatter.of(code.toUpperCase()) ?? original;
}
