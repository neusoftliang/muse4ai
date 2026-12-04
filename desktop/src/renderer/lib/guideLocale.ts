import { pick, type L, type Locale as ContentLocale } from "@content/index";
import type { Locale } from "@shared/i18n";
import chinese from "./guide.zh-CN";

export function guideSourceLocale(locale: Locale): ContentLocale {
  return locale === "vi" ? "vi" : "en";
}

export function pickGuide(value: L, locale: Locale): string {
  if (locale === "zh-CN" && Object.hasOwn(chinese, value.en)) return chinese[value.en];
  return pick(value, guideSourceLocale(locale));
}
