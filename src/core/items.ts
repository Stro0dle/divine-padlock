import { isEqual } from "lodash-es";
import { COMPARED_CRAFT_KEYS, COMPARED_ITEM_PROPERTIES } from "@/config";

type Props = Record<string, unknown>;

function isPlainObject(value: unknown): value is Props {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function pickProperties(props: unknown, keys: readonly string[] = COMPARED_ITEM_PROPERTIES): Props {
    const result: Props = {};
    if (!isPlainObject(props)) return result;
    for (const key of keys) {
        if (Object.hasOwn(props, key)) result[key] = props[key];
    }
    return result;
}

/** Harmless differences (undefined values, `Effect` order/duplicates) must not trigger a restore loop. */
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

export function comparablePropertiesEqual(
    a: unknown,
    b: unknown,
    keys: readonly string[] = COMPARED_ITEM_PROPERTIES
): boolean {
    return isEqual(normalizeProperties(pickProperties(a, keys)), normalizeProperties(pickProperties(b, keys)));
}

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

/** `undefined`, `"Default"` and `["Default", ...]` are the same colour. */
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

/** A worn item as `ServerAppearanceBundle` gives it. */
export interface WornSlot {
    Group: string
    Name: string
    Color?: unknown
    Property?: unknown
    Craft?: unknown
}

/** Empty lists and objects are the same as nothing. */
function meaningfulProperties(props: unknown): Props {
    const result = normalizeProperties(props);
    for (const [key, value] of Object.entries(result)) {
        if (typeof value === "object" && value !== null && Object.keys(value).length === 0) delete result[key];
    }
    return result;
}

export function sameWornItem(a: WornSlot | undefined, b: WornSlot | undefined): boolean {
    if (!a || !b) return a === b;
    return a.Name === b.Name && colorsEqual(a.Color, b.Color) && craftsEqual(a.Craft, b.Craft) &&
        isEqual(meaningfulProperties(a.Property), meaningfulProperties(b.Property));
}

/** `current` with only `groups` taken from `incoming`. */
export function withGroupsFrom<T extends { Group: string }>(current: readonly T[], incoming: readonly T[], groups: readonly string[]): T[] {
    const taken = new Set(groups);
    return [...current.filter((item) => !taken.has(item.Group)), ...incoming.filter((item) => taken.has(item.Group))];
}

/** Groups whose item really differs. */
export function changedGroups(before: readonly WornSlot[], after: readonly WornSlot[]): string[] {
    const slot = (items: readonly WornSlot[], group: string) => items.find((item) => item.Group === group);
    const groups = new Set([...before, ...after].map((item) => item.Group));
    return [...groups].filter((group) => !sameWornItem(slot(before, group), slot(after, group)));
}
