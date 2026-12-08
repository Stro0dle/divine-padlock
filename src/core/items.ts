/**
 * Pure helpers used to decide whether a padlocked item was modified.
 */
import { isEqual } from "lodash-es";
import { COMPARED_CRAFT_KEYS, COMPARED_ITEM_PROPERTIES } from "../config";

type Props = Record<string, unknown>;

function isPlainObject(value: unknown): value is Props {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keeps only `keys` that are present on `props` (own properties). */
export function pickProperties(props: unknown, keys: readonly string[] = COMPARED_ITEM_PROPERTIES): Props {
    const result: Props = {};
    if (!isPlainObject(props)) return result;
    for (const key of keys) {
        if (Object.hasOwn(props, key)) result[key] = props[key];
    }
    return result;
}

/**
 * Normalises properties so harmless differences (undefined values, reordered or duplicated
 * `Effect` entries, undefined `TypeRecord` keys) never trigger a restore loop.
 */
export function normalizeProperties(props: unknown): Props {
    const result: Props = {};
    if (!isPlainObject(props)) return result;
    for (const [key, value] of Object.entries(props)) {
        if (value === undefined) continue;
        if (key === "Effect" && Array.isArray(value)) {
            result[key] = [...new Set(value)].sort();
        } else if (key === "TypeRecord" && isPlainObject(value)) {
            const typeRecord: Props = {};
            for (const [typeKey, typeValue] of Object.entries(value)) {
                if (typeValue !== undefined) typeRecord[typeKey] = typeValue;
            }
            result[key] = typeRecord;
        } else {
            result[key] = value;
        }
    }
    return result;
}

/** Compares only the properties that matter for a padlocked item. */
export function comparablePropertiesEqual(
    a: unknown,
    b: unknown,
    keys: readonly string[] = COMPARED_ITEM_PROPERTIES
): boolean {
    return isEqual(normalizeProperties(pickProperties(a, keys)), normalizeProperties(pickProperties(b, keys)));
}

/** Reduces a crafting record to the compared fields, with stable defaults. */
export function toComparableCraft(craft: unknown): Props | undefined {
    if (!isPlainObject(craft)) return undefined;
    const partial = pickProperties(craft, COMPARED_CRAFT_KEYS);
    partial.Name ??= "";
    partial.Description ??= "";
    partial.Effects ??= {};
    partial.Private ??= false;
    return partial;
}

export function craftsEqual(a: unknown, b: unknown): boolean {
    return isEqual(toComparableCraft(a), toComparableCraft(b));
}

/** Treats `undefined`, `"Default"` and `["Default", ...]` as the same "default" colour. */
function normalizeColor(color: unknown): unknown {
    if (color === undefined || color === null || color === "Default") return undefined;
    if (Array.isArray(color)) {
        const normalized = color.map((c) => (c === undefined || c === null ? "Default" : c));
        return normalized.every((c) => c === "Default") ? undefined : normalized;
    }
    return color;
}

export function colorsEqual(a: unknown, b: unknown): boolean {
    return isEqual(normalizeColor(a), normalizeColor(b));
}
