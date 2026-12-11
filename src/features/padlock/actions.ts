import { t } from "@/i18n";
import { cloneDeep, isEqual } from "lodash-es";
import {
    AttemptLimiter,
    createStoredCombination,
    isCombinationReset,
    verifyCombination,
    type AttemptState,
    type StoredCombination
} from "@/core/combination";
import { changedConfigFields, type ConfigField } from "@/core/configChanges";
import { canSetKeyHolderRole, canUseBaseLock, isBaseLockApplicable, soleKeyPermission } from "@/core/roles";
import type { PadlockConfig } from "@/core/types";
import { sanitizeMemberNumbers, sanitizePadlockUpdate, type PadlockUpdate, type SanitizedUpdate, type UpdateResult } from "@/core/updates";
import { modStorage, saveStorage, schedulePersist } from "@/storage";
import { trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { runInternal } from "./guards";
import { applyEffectiveBaseLock, ensureValidatedLock } from "./lockItem";
import {
    assignSyncedConfig,
    getPadlockSettings,
    getSavedItemData,
    hasKeyToPadlock,
    hasSoleKey,
    isSelfPlaced,
    materializeSyncedConfig,
    memberHoldsKeyTo,
    playerLocks,
    removePadlockEntry,
    selfSetupEndsAt,
    unsyncGroups,
    type RemovalReason
} from "./registry";
import { penalizeWrongCombination } from "./penalty";
import {
    baseLockChangeContext,
    baseLockContextWithPlayer,
    isBaseLockAllowedByPlayerRules,
    relationshipBetween,
    relationshipWithPlayer,
    wearerLockState
} from "./relations";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";

type Group = AssetGroupItemName;

export type CombinationCheck = "ok" | "wrong" | "blocked" | "none";

/** Shared by every path that accepts a combination, so brute force cannot switch packets. */
let limiter: { state: AttemptState; instance: AttemptLimiter } | null = null;

function combinationLimiter(): AttemptLimiter {
    const state = (modStorage.padlock.attempts ??= {});
    if (limiter?.state !== state) {
        limiter = { state, instance: new AttemptLimiter(state, { now: trustedNow }, () => schedulePersist()) };
    }
    return limiter.instance;
}

/** Several padlocks count as one attempt, so a typo in a sync cannot lock the sender out. */
export async function checkPlayerCombinations(sender: number, groups: readonly Group[], value: string): Promise<Map<Group, CombinationCheck>> {
    const results = new Map<Group, CombinationCheck>();
    const targets: { group: Group; stored: StoredCombination }[] = [];
    for (const group of new Set(groups)) {
        const stored = getPadlockSettings(Player, group)?.combination as StoredCombination | undefined;
        // A self-locked wearer cannot use the combination.
        const selfLocked = sender === Player.MemberNumber && isSelfPlaced(Player, group) && selfSetupEndsAt(Player, group) === null;
        // Sole-key padlocks open with the key only.
        if (stored?.hash && !selfLocked && !hasSoleKey(Player, group)) targets.push({ group, stored });
        else results.set(group, "none");
    }
    if (targets.length === 0) return results;

    const limit = combinationLimiter();
    if (limit.isBlocked(sender) || typeof value !== "string" || value === "") {
        for (const { group } of targets) results.set(group, limit.isBlocked(sender) ? "blocked" : "wrong");
        return results;
    }
    const cache = new Map<string, boolean>();
    for (const { group, stored } of targets) {
        const cacheKey = `${stored.salt}:${stored.hash}`;
        if (!cache.has(cacheKey)) cache.set(cacheKey, await verifyCombination(stored, value));
        results.set(group, cache.get(cacheKey) ? "ok" : "wrong");
    }
    if ([...results.values()].includes("ok")) {
        limit.recordSuccess(sender);
    } else {
        limit.recordFailure(sender);
        penalizeWrongCombination(targets.map(({ group }) => group), sender);
        if (limit.isBlocked(sender)) {
            logPadlockEvent({ kind: "combination_lockout", by: sender, detail: `${Math.ceil(limit.blockedFor(sender) / 60_000)} min` });
        }
    }
    return results;
}

export async function checkPlayerCombination(sender: number, group: Group, value: string): Promise<CombinationCheck> {
    return (await checkPlayerCombinations(sender, [group], value)).get(group) ?? "none";
}

/** `combinationResults`: checks already done for this packet; checked here when absent. */
/** `sender` is a member number when they are not in the room (/rdress from elsewhere). */
export async function validatePlayerUpdate(
    sender: Character | number,
    update: PadlockUpdate,
    group: Group,
    combinationResults?: Map<Group, CombinationCheck>
): Promise<UpdateResult> {
    const settings = getPadlockSettings(Player, group);
    const entry = playerLocks()[group];
    const member = typeof sender === "number" ? sender : sender.MemberNumber;
    if (!settings || !entry || typeof member !== "number") return { valid: false };

    let authorized = typeof sender === "number" ? memberHoldsKeyTo(group, sender) : hasKeyToPadlock(group, sender, Player);
    if (!authorized && typeof update.combinationToUnlock === "string" && update.combinationToUnlock !== "") {
        const result = combinationResults?.get(group) ??
            await checkPlayerCombination(member, group, update.combinationToUnlock);
        authorized = result === "ok";
    }

    const relationship = typeof sender === "number" ? relationshipWithPlayer(sender) : relationshipBetween(sender, Player);
    const result = sanitizePadlockUpdate(update, {
        authorized,
        strict: modStorage.padlock.strict === true,
        current: { baseLock: settings.baseLock, minimumRole: settings.minimumRole, soleKey: settings.soleKey },
        soleKey: soleKeyPermission(relationship, member === entry.owner),
        canSetRole: (role) => canSetKeyHolderRole(role, relationship),
        canUseBaseLock: (baseLock) =>
            canUseBaseLock(baseLock, typeof sender === "number"
                ? baseLockContextWithPlayer(sender, entry.owner)
                : baseLockChangeContext(sender, Player, entry.owner)) &&
            isBaseLockApplicable(baseLock, wearerLockState(Player)) &&
            isBaseLockAllowedByPlayerRules(sender, baseLock)
    });
    return result;
}

/** Checks groups `sender` has no key to, as one attempt. */
async function checkUpdateCombination(sender: Character | number, groups: readonly Group[], update: PadlockUpdate): Promise<Map<Group, CombinationCheck>> {
    const value = update.combinationToUnlock;
    const member = typeof sender === "number" ? sender : sender.MemberNumber;
    if (typeof value !== "string" || value === "" || typeof member !== "number") return new Map();
    const holdsKey = (group: Group) => (typeof sender === "number" ? memberHoldsKeyTo(group, sender) : hasKeyToPadlock(group, sender, Player));
    const locked = groups.filter((group) => playerLocks()[group] && !holdsKey(group));
    return locked.length > 0 ? checkPlayerCombinations(member, locked, value) : new Map();
}

/** Also un-syncs the group. */
export async function applyPlayerUpdate(group: Group, update: SanitizedUpdate, by: number): Promise<ConfigField[]> {
    const before = cloneDeep(getPadlockSettings(Player, group));
    materializeSyncedConfig(group);
    const entry = playerLocks()[group];
    if (!entry || !before) return [];

    if (update.unlockTime !== undefined) {
        if (update.unlockTime === "") delete entry.unlockTime;
        else entry.unlockTime = update.unlockTime;
    }
    if (update.combinationToLock !== undefined) {
        if (isCombinationReset(update.combinationToLock.value)) delete entry.combination;
        else entry.combination = await createStoredCombination(update.combinationToLock.type, update.combinationToLock.value);
    }
    if (update.note !== undefined) entry.note = update.note;
    if (update.preventCheatCommands !== undefined) entry.preventCheatCommands = update.preventCheatCommands;
    if (update.preventCheatButtons !== undefined) entry.preventCheatButtons = update.preventCheatButtons;
    if (update.opaque !== undefined) {
        if (update.opaque) entry.opaque = true;
        else delete entry.opaque;
    }
    if (update.hideTimer !== undefined) {
        if (update.hideTimer) entry.hideTimer = true;
        else delete entry.hideTimer;
    }
    if (update.lockOutfit !== undefined) {
        if (update.lockOutfit) entry.lockOutfit = true;
        else delete entry.lockOutfit;
    }
    if (update.onlineTimer !== undefined) {
        if (update.onlineTimer) entry.onlineTimer = true;
        else delete entry.onlineTimer;
    }
    if (update.removeOnTimer !== undefined) {
        if (update.removeOnTimer) entry.removeOnTimer = true;
        else delete entry.removeOnTimer;
    }
    if (update.soleKey !== undefined) {
        if (update.soleKey) entry.soleKey = true;
        else delete entry.soleKey;
    }
    if (update.penaltyMinutes !== undefined) {
        if (update.penaltyMinutes > 0) entry.penaltyMinutes = update.penaltyMinutes;
        else delete entry.penaltyMinutes;
    }
    if (update.memberNumbers !== undefined) entry.memberNumbers = sanitizeMemberNumbers(update.memberNumbers);
    if (update.minimumRole !== undefined) entry.minimumRole = update.minimumRole;

    if (update.baseLock !== undefined) {
        entry.baseLock = update.baseLock;
        const item = InventoryGet(Player, group);
        if (item && item.Asset.Name === entry.item.name) {
            const before = [item.Property?.LockedBy, item.Property?.LockMemberNumber];
            entry.baseLock = ensureValidatedLock(item, group, entry.owner, update.baseLock);
            entry.item = getSavedItemData(item);
            if (before[0] !== item.Property?.LockedBy || before[1] !== item.Property?.LockMemberNumber) {
                runInternal(() => ChatRoomCharacterUpdate(Player));
            }
        }
    }
    unsyncGroups([group]);
    const changed = logConfigChange(group, before, by);
    saveStorage();
    return changed;
}

function logConfigChange(group: Group, before: PadlockConfig, by: number | undefined): ConfigField[] {
    const after = getPadlockSettings(Player, group);
    const changed = after ? changedConfigFields(before, after) : [];
    if (changed.length > 0) logPadlockEvent({ kind: "config_changed", group, by, detail: changed.join(",") });
    return changed;
}

export async function toSyncedConfig(update: SanitizedUpdate): Promise<PadlockConfig> {
    const config: PadlockConfig = {};
    if (update.baseLock !== undefined) config.baseLock = update.baseLock;
    if (update.minimumRole !== undefined) config.minimumRole = update.minimumRole;
    if (update.memberNumbers !== undefined) config.memberNumbers = sanitizeMemberNumbers(update.memberNumbers);
    if (update.note !== undefined) config.note = update.note;
    if (update.preventCheatCommands !== undefined) config.preventCheatCommands = update.preventCheatCommands;
    if (update.preventCheatButtons !== undefined) config.preventCheatButtons = update.preventCheatButtons;
    if (update.opaque) config.opaque = true;
    if (update.soleKey) config.soleKey = true;
    if (update.unlockTime) config.unlockTime = update.unlockTime;
    if (update.hideTimer) config.hideTimer = true;
    if (update.lockOutfit) config.lockOutfit = true;
    if (update.onlineTimer) config.onlineTimer = true;
    if (update.removeOnTimer) config.removeOnTimer = true;
    if (update.penaltyMinutes) config.penaltyMinutes = update.penaltyMinutes;
    if (update.combinationToLock && !isCombinationReset(update.combinationToLock.value)) {
        config.combination = await createStoredCombination(update.combinationToLock.type, update.combinationToLock.value);
    }
    return config;
}

/** No new combination: reuses `inheritFrom`'s if authorized there. `consent`: groups awaiting sole-key consent. */
/** `sender` is a member number when they are not in the room (/rdress from elsewhere). */
export async function syncPlayerPadlocks(
    sender: Character | number,
    groups: readonly Group[],
    update: PadlockUpdate,
    inheritFrom?: Group
): Promise<{ consent: Group[]; changed: boolean }> {
    const checks = await checkUpdateCombination(sender, inheritFrom ? [...groups, inheritFrom] : groups, update);

    let inherited: StoredCombination | undefined;
    if (inheritFrom && update.combinationToLock === undefined) {
        const access = await validatePlayerUpdate(sender, { combinationToUnlock: update.combinationToUnlock }, inheritFrom, checks);
        const stored = getPadlockSettings(Player, inheritFrom)?.combination as StoredCombination | undefined;
        if (access.valid && stored?.hash) inherited = { ...stored };
    }

    const buckets: { update: SanitizedUpdate; groups: Group[] }[] = [];
    const consent: Group[] = [];
    for (const group of new Set(groups)) {
        const result = await validatePlayerUpdate(sender, update, group, checks);
        if (!result.valid) continue;
        if (result.soleKeyConsent) consent.push(group);
        const bucket = buckets.find((b) => isEqual(b.update, result.data));
        if (bucket) bucket.groups.push(group);
        else buckets.push({ update: result.data, groups: [group] });
    }
    let changed = false;
    for (const bucket of buckets) {
        const before = new Map(bucket.groups.map((group) => [group, cloneDeep(getPadlockSettings(Player, group))]));
        const config = await toSyncedConfig(bucket.update);
        if (inherited && !config.combination) config.combination = inherited;
        applySyncedConfig(bucket.groups, config, false);
        for (const [group, settings] of before) {
            if (settings && logConfigChange(group, settings, typeof sender === "number" ? sender : sender.MemberNumber).length > 0) changed = true;
        }
    }
    if (buckets.length > 0) saveStorage();
    return { consent, changed };
}

export function applySyncedConfig(groups: readonly Group[], config: PadlockConfig, save = true): void {
    const synced = assignSyncedConfig(groups, config);
    if (synced.length === 0) return;
    let pushAppearance = false;
    for (const group of synced) {
        if (applyEffectiveBaseLock(group)) pushAppearance = true;
    }
    if (pushAppearance && ServerPlayerIsInChatRoom()) runInternal(() => ChatRoomCharacterUpdate(Player));
    if (save) saveStorage();
}

export function unlockPlayerPadlock(group: Group, reason: RemovalReason, announcement?: (itemName: string) => string): void {
    const item = InventoryGet(Player, group);
    const itemName = item ? itemDisplayName(item) : group;
    removePadlockEntry(group, reason);
    runInternal(() => {
        InventoryUnlock(Player, group);
        if (ServerPlayerIsInChatRoom()) ChatRoomCharacterUpdate(Player);
        else ServerPlayerAppearanceSync();
    });
    saveStorage();
    if (announcement) sendAction(announcement(itemName));
}

export function combinationUnlockMessage(opener: Character): (itemName: string) => string {
    return (itemName) => t("room.combination_unlock", { name: nickname(opener), wearer: nickname(Player), items: itemName });
}
