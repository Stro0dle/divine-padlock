/**
 * Bundled translations. To add a language, drop `<code>.json` next to `en.json` and register it
 * below; missing keys fall back to English.
 */
import { createTranslator, type Dictionary } from "@/core/translator";
import en from "./locales/en.json";
import ru from "./locales/ru.json";
import cn from "./locales/cn.json";

// BC language codes: CN is Simplified Chinese, TW Traditional (served the Simplified text for now).
const DICTIONARIES: Record<string, Dictionary> = { en, ru, cn, tw: cn };

export const t = createTranslator(DICTIONARIES, "en", () =>
    typeof TranslationLanguage === "string" && TranslationLanguage ? TranslationLanguage : "en"
);
