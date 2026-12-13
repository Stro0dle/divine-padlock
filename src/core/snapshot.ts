/**
 * Room snapshot omits profiles (plain-text combinations), combination secrets, attempts, log, ledger,
 * and item restore data (big outfits would overflow BC's hidden message size).
 */
import { LIMITS } from "@/config";
import { isPenaltyMinutes } from "./timerRules";
import { isCombinationType } from "./combination";
import { isBaseLock, isKeyHolderRole, isPutRole, isRemoteRole } from "./roles";
import { sanitizeMemberNumbers, sanitizeNote } from "./updates";
import { publicConfig } from "./syncGroups";
import { sanitizeStrictState } from "./strict";
import { sanitizeRemoteLock } from "./remoteLock";
import { sanitizeCollarLock } from "./collarLock";
import { sanitizeSettingsLock } from "./ownerSettings";
import type { ModStorage, PadlockConfig, PadlockEntry, SyncedConfig } from "./types";

type Group = AssetGroupItemName;

function compactConfig(source: PadlockConfig): PadlockConfig {
    const config: PadlockConfig = {};
    if (source.baseLock) config.baseLock = source.baseLock;
    if (source.minimumRole !== undefined) config.minimumRole = source.minimumRole;
    if (Array.isArray(source.memberNumbers) && source.memberNumbers.length > 0) config.memberNumbers = [...source.memberNumbers];
    if (source.note) config.note = source.note;
    if (source.preventCheatCommands) config.preventCheatCommands = true;
    if (source.preventCheatButtons) config.preventCheatButtons = true;
    if (source.opaque) config.opaque = true;
    if (source.soleKey) config.soleKey = true;
    if (source.unlockTime) config.unlockTime = source.unlockTime;
    if (source.hideTimer) config.hideTimer = true;
    if (source.lockOutfit) config.lockOutfit = true;
    if (source.onlineTimer) config.onlineTimer = true;
    if (source.removeOnTimer) config.removeOnTimer = true;
    if (source.penaltyMinutes) config.penaltyMinutes = source.penaltyMinutes;
    if (source.combination) config.combination = { type: source.combination.type };
    return config;
}

export function buildPublicSnapshot(storage: ModStorage, version: string): ModStorage {
    const locks: Partial<Record<Group, PadlockEntry>> = {};
    for (const [group, entry] of Object.entries(storage.padlock.locks ?? {}) as [Group, PadlockEntry | undefined][]) {
        if (!entry?.item?.name) continue;
        locks[group] = { ...compactConfig(entry), item: { name: entry.item.name }, owner: entry.owner };
    }
    return {
        version,
        remoteControl: {
            enabled: storage.remoteControl.enabled,
            notifyOthers: storage.remoteControl.notifyOthers,
            connectMinimumRole: storage.remoteControl.connectMinimumRole,
            ...sanitizeRemoteLock(storage.remoteControl as Record<string, unknown>)
        },
        misc: {},
        padlock: {
            enabled: storage.padlock.enabled,
            ...sanitizeStrictState(storage.padlock as Record<string, unknown>),
            ...sanitizeCollarLock(storage.padlock as Record<string, unknown>),
            ...sanitizeSettingsLock(storage.padlock as Record<string, unknown>),
            putMinimumRole: storage.padlock.putMinimumRole,
            antiGarbleOff: storage.padlock.antiGarbleOff === true || undefined,
            antiGarbleRole: storage.padlock.antiGarbleRole,
            antiDeafOff: storage.padlock.antiDeafOff === true || undefined,
            antiDeafRole: storage.padlock.antiDeafRole,
            bcxOff: storage.padlock.bcxOff === true || undefined,
            bcxRole: storage.padlock.bcxRole,
            synced: (storage.padlock.synced ?? []).map((s) => ({ ...publicConfig(compactConfig(s)), groupNames: [...s.groupNames] })),
            locks
        }
    };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isGroupName = (v: unknown): v is Group => typeof v === "string" && /^Item\w{1,40}$/.test(v);

/** Never keeps combination secrets. */
export function sanitizePublicConfig(raw: Record<string, unknown>): PadlockConfig {
    return sanitizeConfig(raw);
}

function sanitizeConfig(raw: Record<string, unknown>): PadlockConfig {
    const config: PadlockConfig = {};
    if (isBaseLock(raw.baseLock)) config.baseLock = raw.baseLock;
    if (isKeyHolderRole(raw.minimumRole)) config.minimumRole = raw.minimumRole;
    if (Array.isArray(raw.memberNumbers)) config.memberNumbers = sanitizeMemberNumbers(raw.memberNumbers);
    if (typeof raw.note === "string") config.note = sanitizeNote(raw.note);
    if (raw.preventCheatCommands === true) config.preventCheatCommands = true;
    if (raw.preventCheatButtons === true) config.preventCheatButtons = true;
    if (raw.opaque === true) config.opaque = true;
    if (raw.soleKey === true) config.soleKey = true;
    if (typeof raw.unlockTime === "string" && raw.unlockTime.length <= 40) config.unlockTime = raw.unlockTime;
    if (raw.hideTimer === true) config.hideTimer = true;
    if (raw.lockOutfit === true) config.lockOutfit = true;
    if (raw.onlineTimer === true) config.onlineTimer = true;
    if (raw.removeOnTimer === true) config.removeOnTimer = true;
    if (isPenaltyMinutes(raw.penaltyMinutes) && raw.penaltyMinutes > 0) config.penaltyMinutes = raw.penaltyMinutes;
    if (isObject(raw.combination) && isCombinationType(raw.combination.type)) config.combination = { type: raw.combination.type };
    return config;
}

/** Drops unknown or malformed fields; `null` when not a storage object. */
export function sanitizeRemoteStorage(raw: unknown): ModStorage | null {
    if (!isObject(raw) || !isObject(raw.padlock)) return null;
    const padlock = raw.padlock;
    const remoteControl = isObject(raw.remoteControl) ? raw.remoteControl : {};

    const locks: Partial<Record<Group, PadlockEntry>> = {};
    if (isObject(padlock.locks)) {
        let count = 0;
        for (const [group, entry] of Object.entries(padlock.locks)) {
            if (count >= LIMITS.groupNamesMax) break;
            if (!isGroupName(group) || !isObject(entry) || !isObject(entry.item)) continue;
            if (typeof entry.item.name !== "string" || !Number.isSafeInteger(entry.owner)) continue;
            locks[group] = { ...sanitizeConfig(entry), item: { name: entry.item.name }, owner: entry.owner as number };
            count++;
        }
    }

    const synced: SyncedConfig[] = [];
    if (Array.isArray(padlock.synced)) {
        for (const entry of padlock.synced.slice(0, LIMITS.groupNamesMax)) {
            if (!isObject(entry) || !Array.isArray(entry.groupNames)) continue;
            const groupNames = [...new Set(entry.groupNames.filter(isGroupName))].slice(0, LIMITS.groupNamesMax);
            if (groupNames.length > 0) synced.push({ ...sanitizeConfig(entry), groupNames });
        }
    }

    return {
        version: typeof raw.version === "string" ? raw.version.slice(0, 40) : "",
        misc: {},
        remoteControl: {
            enabled: remoteControl.enabled === true,
            notifyOthers: typeof remoteControl.notifyOthers === "boolean" ? remoteControl.notifyOthers : undefined,
            connectMinimumRole: isRemoteRole(remoteControl.connectMinimumRole) ? remoteControl.connectMinimumRole : undefined,
            ...sanitizeRemoteLock(remoteControl)
        },
        padlock: {
            enabled: padlock.enabled === true,
            ...sanitizeStrictState(padlock),
            ...sanitizeCollarLock(padlock),
            ...sanitizeSettingsLock(padlock),
            putMinimumRole: isPutRole(padlock.putMinimumRole) ? padlock.putMinimumRole : undefined,
            antiGarbleOff: padlock.antiGarbleOff === true || undefined,
            antiGarbleRole: isPutRole(padlock.antiGarbleRole) ? padlock.antiGarbleRole : undefined,
            antiDeafOff: padlock.antiDeafOff === true || undefined,
            antiDeafRole: isPutRole(padlock.antiDeafRole) ? padlock.antiDeafRole : undefined,
            bcxOff: padlock.bcxOff === true || undefined,
            bcxRole: isPutRole(padlock.bcxRole) ? padlock.bcxRole : undefined,
            synced,
            locks
        }
    };
}
