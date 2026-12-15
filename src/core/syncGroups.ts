import { cloneDeep, isEqual } from "lodash-es";
import { BaseLock, KeyHolderRole } from "./roles";
import type { PadlockConfig, SyncedConfig } from "./types";

type Group = AssetGroupItemName;

function splitConfig(entry: SyncedConfig): PadlockConfig {
    const { groupNames: _groupNames, ...config } = entry;
    return config;
}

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

export function findSyncedConfig(list: readonly SyncedConfig[] | undefined, group: Group): PadlockConfig | null {
    const entry = list?.find((c) => c.groupNames?.includes(group));
    return entry ? splitConfig(entry) : null;
}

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

export function publicConfig<T extends PadlockConfig>(config: T): T {
    if (!config.combination) return config;
    return { ...config, combination: { type: config.combination.type } };
}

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
        lockOutfit: config.lockOutfit === true,
        onlineTimer: config.onlineTimer === true,
        removeOnTimer: config.removeOnTimer === true,
        penaltyMinutes: config.penaltyMinutes ?? 0
    };
    if (config.combination?.type) comparable.combination = { type: config.combination.type };
    return comparable;
}

export function isGroupSyncedWith(
    list: readonly SyncedConfig[] | undefined,
    group: Group,
    config: PadlockConfig
): boolean {
    const synced = findSyncedConfig(list, group);
    if (!synced) return false;
    return isEqual(comparableConfig(synced), comparableConfig(config));
}
