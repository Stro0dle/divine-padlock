import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import ru from "@/i18n/locales/ru.json";
import { createTranslator, type Dictionary } from "@/core/translator";

function flattenKeys(dictionary: Dictionary, prefix = ""): string[] {
    return Object.entries(dictionary).flatMap(([key, value]) =>
        typeof value === "string" ? [`${prefix}${key}`] : flattenKeys(value, `${prefix}${key}.`)
    );
}

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith(".ts") ? [path] : [];
    });
}

/** Translation keys referenced with a literal string in the sources (`t("x")`, and editor helpers). */
function usedKeys(): string[] {
    const prefixes: Record<string, string> = { t: "", tx: "settings.padlock_editor.", t2: "settings.padlock_editor." };
    const keys = new Set<string>();
    for (const file of sourceFiles(join(__dirname, "..", "src"))) {
        const source = readFileSync(file, "utf8");
        for (const match of source.matchAll(/\b(t|tx|t2)\(\s*["']([a-z0-9_.]+)["']/g)) {
            keys.add(prefixes[match[1]] + match[2]);
        }
    }
    return [...keys];
}

describe("translations", () => {
    const englishKeys = new Set(flattenKeys(en as Dictionary));

    it("defines every key used in the sources", () => {
        const keys = usedKeys();
        expect(keys.length).toBeGreaterThan(50);
        expect(keys.filter((key) => !englishKeys.has(key))).toEqual([]);
    });

    const localesDir = join(__dirname, "..", "src", "i18n", "locales");
    const locales = readdirSync(localesDir)
        .filter((name) => name.endsWith(".json"))
        .map((name) => [name.slice(0, -5), JSON.parse(readFileSync(join(localesDir, name), "utf8")) as Dictionary] as const);
    const values = (dictionary: Dictionary, prefix = ""): [string, string][] =>
        Object.entries(dictionary).flatMap(([key, value]) =>
            typeof value === "string" ? [[`${prefix}${key}`, value] as [string, string]] : values(value, `${prefix}${key}.`)
        );
    const placeholders = (text: string) => [...new Set(text.match(/\$[a-z]+/g))].sort().join(",");
    const english = new Map(values(en as Dictionary));

    it("registers every locale file", () => {
        const index = readFileSync(join(__dirname, "..", "src", "i18n", "index.ts"), "utf8");
        expect(locales.length).toBeGreaterThan(10);
        expect(locales.filter(([code]) => !index.includes(`code: "${code}"`)).map(([code]) => code)).toEqual([]);
    });

    it.each(locales.map(([code, dictionary]) => [code, dictionary]))("%s has exactly the English keys", (_code, dictionary) => {
        const keys = flattenKeys(dictionary as Dictionary);
        expect(keys.filter((key) => !englishKeys.has(key))).toEqual([]);
        expect([...englishKeys].filter((key) => !keys.includes(key))).toEqual([]);
    });

    it.each(locales.map(([code, dictionary]) => [code, dictionary]))("%s keeps the English $placeholders", (_code, dictionary) => {
        const differs = values(dictionary as Dictionary).filter(([key, text]) => placeholders(text) !== placeholders(english.get(key) ?? ""));
        expect(differs.map(([key]) => key)).toEqual([]);
    });

    it.each(locales.map(([code, dictionary]) => [code, dictionary]))("%s contains no HTML markup", (_code, dictionary) => {
        const markup = /<\/?[a-z][^>]*>|&(?:[a-z]+|#\d+);/i;
        expect(values(dictionary as Dictionary).filter(([, text]) => markup.test(text)).map(([key]) => key)).toEqual([]);
    });

    it("falls back to English for keys missing in Russian", () => {
        const partial = structuredClone(ru) as typeof ru;
        delete (partial.settings.padlock_editor as Partial<typeof partial.settings.padlock_editor>).prevent_cheat_buttons;
        const t = createTranslator({ en: en as Dictionary, ru: partial as Dictionary }, "en", () => "ru");
        expect(t("settings.padlock_editor.prevent_cheat_buttons")).toBe("Block cheat buttons");
        expect(t("common.padlock")).toBe("Divine Padlock");
    });
});
