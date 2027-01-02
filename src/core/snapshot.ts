import { LIMITS } from "@/config";
import { isPenaltyMinutes, TIMER_KEYS } from "./timerRules";
import { isCombinationType } from "./combination";
import { isBaseLock, isKeyHolderRole, isPutRole, isRemoteRole } from "./roles";
import { sanitizeMemberNumbers, sanitizeNote } from "./updates";
import { publicConfig } from "./syncGroups";
import { sanitizeStrictState } from "./strict";
import { sanitizeRemoteLock } from "./remoteLock";
import { sanitizeCollarLock } from "./collarLock";
import { sanitizeSettingsLock } from "./ownerSettings";
import { PADLOCK_FLAGS, type ModStorage, type PadlockConfig, type PadlockEntry, type SyncedConfig } from "./types";
import { isGroupName } from "./guards";
import { isEraseTime } from "./eraseDelay";
import { sanitizeSlotLock } from "./slotLock";
import { BLOCK_FLAGS, sanitizeBlockedBy } from "./antiDeaf";

type Group = AssetGroupItemName;

function compactConfig(source: PadlockConfig): PadlockConfig {
    const config: PadlockConfig = {};
    if (source.baseLock) config.baseLock = source.baseLock;
    if (source.minimumRole !== undefined) config.minimumRole = source.minimumRole;
    if (Array.isArray(source.memberNumbers) && source.memberNumbers.length > 0) config.memberNumbers = [...source.memberNumbers];
    if (source.note) config.note = source.note;
    for (const flag of PADLOCK_FLAGS) if (source[flag]) config[flag] = true;
    for (const key of TIMER_KEYS) if (source[key]) config[key] = source[key];
    if (source.penaltyMinutes) config.penaltyMinutes = source.penaltyMinutes;
    if (source.combination) config.combination = { type: source.combination.type };
    return config;
}

export function buildPublicSnapshot(storage: ModStorage, version: string, forOwner = false): ModStorage {
    const locks: Partial<Record<Group, PadlockEntry>> = {};
    for (const [group, entry] of Object.entries(storage.padlock.locks ?? {}) as [Group, PadlockEntry | undefined][]) {
        if (!entry?.item?.name) continue;
        // Only the item name: full outfits overflow BC's hidden message size.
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
            hideFriends: storage.padlock.hideFriends === true || undefined,
            hideFriendsRole: storage.padlock.hideFriendsRole,
            visibleFriends: forOwner ? sanitizeMemberNumbers(storage.padlock.visibleFriends) : undefined,
            antiGarbleOff: storage.padlock.antiGarbleOff === true || undefined,
            antiGarbleRole: storage.padlock.antiGarbleRole,
            antiDeafOff: storage.padlock.antiDeafOff === true || undefined,
            deafOocOff: storage.padlock.deafOocOff === true || undefined,
            antiDeafRole: storage.padlock.antiDeafRole,
            bcxOff: storage.padlock.bcxOff === true || undefined,
            bcxRole: storage.padlock.bcxRole,
            itemRemovalOff: storage.padlock.itemRemovalOff === true || undefined,
            clothChangesOff: storage.padlock.clothChangesOff === true || undefined,
            clothesRole: storage.padlock.clothesRole,
            changesRole: storage.padlock.changesRole,
            slotLock: storage.padlock.slotLock,
            slotsRole: storage.padlock.slotsRole,
            slotsMembers: storage.padlock.slotsMembers,
            interactionsLocked: storage.padlock.interactionsLocked === true || undefined,
            interactionsRole: storage.padlock.interactionsRole,
            blockedBy: storage.padlock.blockedBy,
            eraseAt: storage.padlock.eraseAt,
            synced: (storage.padlock.synced ?? []).map((s) => ({ ...publicConfig(compactConfig(s)), groupNames: [...s.groupNames] })),
            locks
        }
    };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function sanitizePublicConfig(raw: Record<string, unknown>): PadlockConfig {
    return sanitizeConfig(raw);
}

function sanitizeConfig(raw: Record<string, unknown>): PadlockConfig {
    const config: PadlockConfig = {};
    if (isBaseLock(raw.baseLock)) config.baseLock = raw.baseLock;
    if (isKeyHolderRole(raw.minimumRole)) config.minimumRole = raw.minimumRole;
    if (Array.isArray(raw.memberNumbers)) config.memberNumbers = sanitizeMemberNumbers(raw.memberNumbers);
    if (typeof raw.note === "string") config.note = sanitizeNote(raw.note);
    for (const flag of PADLOCK_FLAGS) if (raw[flag] === true) config[flag] = true;
    for (const key of TIMER_KEYS) {
        const time = raw[key];
        if (typeof time === "string" && time.length <= 40) config[key] = time;
    }
    if (isPenaltyMinutes(raw.penaltyMinutes) && raw.penaltyMinutes > 0) config.penaltyMinutes = raw.penaltyMinutes;
    if (isObject(raw.combination) && isCombinationType(raw.combination.type)) config.combination = { type: raw.combination.type };
    return config;
}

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
            hideFriends: padlock.hideFriends === true || undefined,
            hideFriendsRole: isPutRole(padlock.hideFriendsRole) ? padlock.hideFriendsRole : undefined,
            visibleFriends: sanitizeMemberNumbers(padlock.visibleFriends),
            antiGarbleOff: padlock.antiGarbleOff === true || undefined,
            antiGarbleRole: isPutRole(padlock.antiGarbleRole) ? padlock.antiGarbleRole : undefined,
            antiDeafOff: padlock.antiDeafOff === true || undefined,
            deafOocOff: padlock.deafOocOff === true || undefined,
            antiDeafRole: isPutRole(padlock.antiDeafRole) ? padlock.antiDeafRole : undefined,
            bcxOff: padlock.bcxOff === true || undefined,
            bcxRole: isPutRole(padlock.bcxRole) ? padlock.bcxRole : undefined,
            itemRemovalOff: padlock.itemRemovalOff === true || undefined,
            clothChangesOff: padlock.clothChangesOff === true || undefined,
            clothesRole: isPutRole(padlock.clothesRole) ? padlock.clothesRole : undefined,
            changesRole: isPutRole(padlock.changesRole) ? padlock.changesRole : undefined,
            slotLock: sanitizeSlotLock(padlock.slotLock),
            slotsRole: isPutRole(padlock.slotsRole) ? padlock.slotsRole : undefined,
            slotsMembers: sanitizeMemberNumbers(padlock.slotsMembers),
            interactionsLocked: padlock.interactionsLocked === true || undefined,
            interactionsRole: isPutRole(padlock.interactionsRole) ? padlock.interactionsRole : undefined,
            blockedBy: sanitizeBlockedBy(padlock.blockedBy, (kind) => padlock[BLOCK_FLAGS[kind]] === true),
            eraseAt: isEraseTime(padlock.eraseAt) ? padlock.eraseAt : undefined,
            synced,
            locks
        }
    };
}
