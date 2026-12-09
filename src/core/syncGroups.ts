/**
 * Immutable operations on the list of synced padlock configurations.
 * A group name belongs to at most one synced configuration.
 */
import { cloneDeep, isEqual } from "lodash-es";
import { BaseLock, KeyHolderRole } from "./roles";
import type { PadlockConfig, SyncedConfig } from "./types";

type Group = AssetGroupItemName;

function splitConfig(entry: SyncedConfig): PadlockConfig {
    const { groupNames: _groupNames, ...config } = entry;
    return config;
}

/** Removes `groups` from every synced config and drops configs left empty. */
export function withoutGroups(list: readonly SyncedConfig[] | undefined, groups: readonly Group[]): SyncedConfig[] {
    if (!list) return [];
    const removed = new Set(groups);
    const result: SyncedConfig[] = [];
    for (const entry of list) {
        const remaining = (entry.groupNames ?? []).filter((g) => !removed.has(g));
        if (remaining.length > 0) result.push({ ...entry, groupNames: remaining });
    }
    return result;
}

/**
 * Assigns `groups` to `config`. Groups are first removed from any other config; if an
 * identical config already exists the groups are merged into it.
 */
export function withGroupsAssigned(
    list: readonly SyncedConfig[] | undefined,
    groups: readonly Group[],
    config: PadlockConfig
): SyncedConfig[] {
    const unique = [...new Set(groups)];
    if (unique.length === 0) return list ? [...list] : [];
    const result = withoutGroups(list, unique);
    const index = result.findIndex((entry) => isEqual(splitConfig(entry), config));
    if (index !== -1) {
        const existing = result[index];
        result[index] = { ...existing, groupNames: [...new Set([...existing.groupNames, ...unique])] };
    } else {
        result.push({ ...cloneDeep(config), groupNames: unique });
    }
    return result;
}

/** Returns the config `group` is synced with, without its `groupNames`. */
export function findSyncedConfig(list: readonly SyncedConfig[] | undefined, group: Group): PadlockConfig | null {
    const entry = list?.find((c) => c.groupNames?.includes(group));
    return entry ? splitConfig(entry) : null;
}

/** Removes groups for which `keep` returns false; reports whether anything changed. */
export function pruneSyncedConfigs(
    list: readonly SyncedConfig[] | undefined,
    keep: (group: Group) => boolean
): { list: SyncedConfig[]; changed: boolean } {
    if (!list) return { list: [], changed: false };
    let changed = false;
    const result: SyncedConfig[] = [];
    for (const entry of list) {
        const original = Array.isArray(entry.groupNames) ? entry.groupNames : [];
        const kept = [...new Set(original.filter(keep))];
        if (kept.length !== original.length) changed = true;
        if (kept.length > 0) result.push({ ...entry, groupNames: kept });
        else changed = true;
    }
    return { list: result, changed };
}

/** Removes secrets (combination hash / salt) so configs can be compared across players. */
export function publicConfig<T extends PadlockConfig>(config: T): T {
    if (!config.combination) return config;
    return { ...config, combination: { type: config.combination.type } };
}

/**
 * The config with every unset option replaced by the value it means (no note = "", no role =
 * Public, ...), so two configs that behave the same compare equal. Secrets are removed.
 */
export function comparableConfig(config: PadlockConfig): PadlockConfig {
    const comparable: PadlockConfig = {
        baseLock: config.baseLock ?? BaseLock.EXCLUSIVE,
        minimumRole: config.minimumRole ?? KeyHolderRole.PUBLIC,
        memberNumbers: [...(config.memberNumbers ?? [])].sort((a, b) => a - b),
        note: config.note ?? "",
        preventCheatCommands: config.preventCheatCommands === true,
        preventCheatButtons: config.preventCheatButtons === true,
        opaque: config.opaque === true,
        soleKey: config.soleKey === true,
        unlockTime: config.unlockTime || undefined,
        hideTimer: config.hideTimer === true,
        penaltyMinutes: config.penaltyMinutes ?? 0
    };
    if (config.combination?.type) comparable.combination = { type: config.combination.type };
    return comparable;
}

/** Whether `group` is synced with a config equivalent to `config` (secrets ignored). */
export function isGroupSyncedWith(
    list: readonly SyncedConfig[] | undefined,
    group: Group,
    config: PadlockConfig
): boolean {
    const synced = findSyncedConfig(list, group);
    if (!synced) return false;
    return isEqual(comparableConfig(synced), comparableConfig(config));
}
