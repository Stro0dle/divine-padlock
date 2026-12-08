/**
 * Bundled translations. To add a language, drop `<code>.json` next to `en.json` and register it
 * below; missing keys fall back to English.
 */
import { createTranslator, type Dictionary } from "@/core/translator";
import en from "./locales/en.json";
import ru from "./locales/ru.json";

const DICTIONARIES: Record<string, Dictionary> = { en, ru };

export const t = createTranslator(DICTIONARIES, "en", () =>
    typeof TranslationLanguage === "string" && TranslationLanguage ? TranslationLanguage : "en"
);
