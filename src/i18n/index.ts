import { createTranslator, type Dictionary } from "@/core/translator";
import en from "./locales/en.json";
import fr from "./locales/fr.json";
import de from "./locales/de.json";
import es from "./locales/es.json";
import pt from "./locales/pt.json";
import it from "./locales/it.json";
import pl from "./locales/pl.json";
import ru from "./locales/ru.json";
import ua from "./locales/ua.json";
import cn from "./locales/cn.json";
import tw from "./locales/tw.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import vi from "./locales/vi.json";
import { modStorage } from "@/storage";

export const LANGUAGES: readonly { code: string; name: string; dictionary: Dictionary }[] = [
    { code: "en", name: "English", dictionary: en },
    { code: "fr", name: "Français", dictionary: fr },
    { code: "de", name: "Deutsch", dictionary: de },
    { code: "es", name: "Español", dictionary: es },
    { code: "pt", name: "Português", dictionary: pt },
    { code: "it", name: "Italiano", dictionary: it },
    { code: "pl", name: "Polski", dictionary: pl },
    { code: "ru", name: "Русский", dictionary: ru },
    { code: "ua", name: "Українська", dictionary: ua },
    { code: "cn", name: "简体中文", dictionary: cn },
    { code: "tw", name: "繁體中文", dictionary: tw },
    { code: "ja", name: "日本語", dictionary: ja },
    { code: "ko", name: "한국어", dictionary: ko },
    { code: "vi", name: "Tiếng Việt", dictionary: vi }
];

const DICTIONARIES: Record<string, Dictionary> = Object.fromEntries(LANGUAGES.map((language) => [language.code, language.dictionary]));

export const isLanguage = (code: unknown): code is string => LANGUAGES.some((language) => language.code === code);

export function activeLanguage(): string {
    const locale = currentLocale().toLowerCase();
    return isLanguage(locale) ? locale : "en";
}

const LANGUAGE_TAGS: Record<string, string> = { cn: "zh-CN", tw: "zh-TW", ua: "uk" };

export const languageTag = (): string => LANGUAGE_TAGS[activeLanguage()] ?? activeLanguage();

function currentLocale(): string {
    const chosen = modStorage?.misc?.language;
    if (isLanguage(chosen)) return chosen;
    return typeof TranslationLanguage === "string" && TranslationLanguage ? TranslationLanguage : "en";
}

export const t = createTranslator(DICTIONARIES, "en", currentLocale);
