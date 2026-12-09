/**
 * Bundled translations. To add a language, drop `<code>.json` next to `en.json` and register it
 * below; missing keys fall back to English.
 */
import { createTranslator, type Dictionary } from "@/core/translator";
import en from "./locales/en.json";
import ru from "./locales/ru.json";
import cn from "./locales/cn.json";
import { modStorage } from "@/storage";

// BC language codes: CN is Simplified Chinese, TW Traditional (served the Simplified text for now).
const DICTIONARIES: Record<string, Dictionary> = { en, ru, cn, tw: cn };

/** Languages offered in the settings, each named in its own language. */
export const LANGUAGES: readonly { code: string; name: string }[] = [
    { code: "en", name: "English" },
    { code: "cn", name: "简体中文" },
    { code: "ru", name: "Русский" }
];

export const isLanguage = (code: unknown): code is string => LANGUAGES.some((language) => language.code === code);

/** The language chosen in the mod's settings, otherwise Bondage Club's. */
function currentLocale(): string {
    const chosen = modStorage?.misc?.language;
    if (isLanguage(chosen)) return chosen;
    return typeof TranslationLanguage === "string" && TranslationLanguage ? TranslationLanguage : "en";
}

export const t = createTranslator(DICTIONARIES, "en", currentLocale);
