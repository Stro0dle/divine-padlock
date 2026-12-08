/**
 * Minimal translator over nested JSON dictionaries, with `$name` replacements and a
 * fallback locale. Pure: the current locale is provided by a callback.
 */

export type Dictionary = { [key: string]: string | Dictionary };

function lookup(dictionary: Dictionary | undefined, path: string): string | undefined {
    let current: string | Dictionary | undefined = dictionary;
    for (const segment of path.split(".")) {
        if (typeof current !== "object" || current === null || !(segment in current)) return undefined;
        current = current[segment];
    }
    return typeof current === "string" ? current : undefined;
}

export function applyReplacements(text: string, replacements?: Record<string, string | number>): string {
    if (!replacements) return text;
    let result = text;
    for (const [key, value] of Object.entries(replacements)) {
        result = result.replaceAll(`$${key}`, String(value));
    }
    return result;
}

export interface Translator {
    (key: string, replacements?: Record<string, string | number>): string
    has(key: string): boolean
}

export function createTranslator(
    dictionaries: Readonly<Record<string, Dictionary>>,
    fallbackLocale: string,
    getLocale: () => string
): Translator {
    const resolve = (key: string): string | undefined => {
        const locale = getLocale().toLowerCase();
        return lookup(dictionaries[locale], key) ?? lookup(dictionaries[fallbackLocale], key);
    };
    const translate = ((key, replacements) => {
        const text = resolve(key);
        return text === undefined ? key : applyReplacements(text, replacements);
    }) as Translator;
    translate.has = (key) => resolve(key) !== undefined;
    return translate;
}
