/** New language: add `<code>.json` and register it below. Missing keys fall back to English. */
import { createTranslator, type Dictionary } from "@/core/translator";
import en from "./locales/en.json";
import ru from "./locales/ru.json";
import cn from "./locales/cn.json";
import { modStorage } from "@/storage";

// BC codes: CN Simplified, TW Traditional (served Simplified for now).
const DICTIONARIES: Record<string, Dictionary> = { en, ru, cn, tw: cn };

/** Each named in its own language. */
export const LANGUAGES: readonly { code: string; name: string }[] = [
    { code: "en", name: "English" },
    { code: "cn", name: "简体中文" },
    { code: "ru", name: "Русский" }
];

export const isLanguage = (code: unknown): code is string => LANGUAGES.some((language) => language.code === code);

function currentLocale(): string {
    const chosen = modStorage?.misc?.language;
    if (isLanguage(chosen)) return chosen;
    return typeof TranslationLanguage === "string" && TranslationLanguage ? TranslationLanguage : "en";
}

export const t = createTranslator(DICTIONARIES, "en", currentLocale);
