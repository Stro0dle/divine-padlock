import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import ru from "@/i18n/locales/ru.json";
import cn from "@/i18n/locales/cn.json";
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

    it("translates every English key in Chinese, and nothing else", () => {
        const chinese = flattenKeys(cn as Dictionary);
        expect(chinese.filter((key) => !englishKeys.has(key))).toEqual([]);
        expect([...englishKeys].filter((key) => !chinese.includes(key))).toEqual([]);
    });

    it("keeps the $placeholders of the English text in Chinese", () => {
        const placeholders = (text: string) => (text.match(/\$[a-z]+/g) ?? []).sort().join(",");
        const zh = createTranslator({ cn: cn as Dictionary }, "cn", () => "cn");
        const en2 = createTranslator({ en: en as Dictionary }, "en", () => "en");
        const raw = (translator: typeof zh, key: string) => translator(key);
        const differs = [...englishKeys].filter((key) => placeholders(raw(en2, key)) !== placeholders(raw(zh, key)));
        expect(differs).toEqual([]);
    });

    it("has no Russian key that English lacks", () => {
        const extra = flattenKeys(ru as Dictionary).filter((key) => !englishKeys.has(key));
        expect(extra).toEqual([]);
    });

    it("contains no HTML markup (the UI renders text, not HTML)", () => {
        const markup = /<\/?[a-z][^>]*>|&(?:[a-z]+|#\d+);/i;
        const values = (dictionary: Dictionary, prefix = ""): [string, string][] =>
            Object.entries(dictionary).flatMap(([key, value]) =>
                typeof value === "string" ? [[`${prefix}${key}`, value] as [string, string]] : values(value, `${prefix}${key}.`)
            );
        for (const locale of [en, ru, cn] as Dictionary[]) {
            expect(values(locale).filter(([, value]) => markup.test(value)).map(([key]) => key)).toEqual([]);
        }
    });

    it("falls back to English for keys missing in Russian", () => {
        const partial = structuredClone(ru) as typeof ru;
        delete (partial.settings.padlock_editor as Partial<typeof partial.settings.padlock_editor>).prevent_cheat_buttons;
        const t = createTranslator({ en: en as Dictionary, ru: partial as Dictionary }, "en", () => "ru");
        expect(t("settings.padlock_editor.prevent_cheat_buttons")).toBe("Block cheat buttons");
        expect(t("common.padlock")).toBe("Divine Padlock");
    });
});
