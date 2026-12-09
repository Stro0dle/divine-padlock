/**
 * Business operations on the player's padlocks: validating and applying configuration
 * updates, syncing configurations, checking combinations and unlocking.
 */
import { isEqual } from "lodash-es";
import {
    AttemptLimiter,
    createStoredCombination,
    isCombinationReset,
    verifyCombination,
    type AttemptState,
    type StoredCombination
} from "@/core/combination";
import { isBaseLockApplicable, soleKeyPermission } from "@/core/roles";
import type { PadlockConfig } from "@/core/types";
import { sanitizeMemberNumbers, sanitizePadlockUpdate, type PadlockUpdate, type SanitizedUpdate, type UpdateResult } from "@/core/updates";
import { modStorage, saveStorage, schedulePersist } from "@/storage";
import { trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { runInternal } from "./guards";
import { applyEffectiveBaseLock, ensureValidatedLock } from "./lockItem";
import {
    assignSyncedConfig,
    canSetKeyHolderRoleOn,
    canUseBaseLockOn,
    getPadlockSettings,
    getSavedItemData,
    hasKeyToPadlock,
    hasSoleKey,
    isSelfPlaced,
    materializeSyncedConfig,
    playerLocks,
    removePadlockEntry,
    selfSetupEndsAt,
    unsyncGroups,
    type RemovalReason
} from "./registry";
import { penalizeWrongCombination } from "./penalty";
import { isBaseLockAllowedByPlayerRules, relationshipBetween, wearerLockState } from "./relations";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";

type Group = AssetGroupItemName;

export type CombinationCheck = "ok" | "wrong" | "blocked" | "none";

/** Shared by every path that accepts a combination, so brute force cannot switch packets. */
let limiter: { state: AttemptState; instance: AttemptLimiter } | null = null;

/** Limiter persisted in the player's storage and running on the trusted clock. */
function combinationLimiter(): AttemptLimiter {
    const state = (modStorage.padlock.attempts ??= {});
    if (limiter?.state !== state) {
        limiter = { state, instance: new AttemptLimiter(state, { now: trustedNow }, () => schedulePersist()) };
    }
    return limiter.instance;
}

/**
 * Checks one combination against several of the player's padlocks. However many padlocks are
 * tried, it counts as a single attempt for the sender (a typo in a sync must not lock them out).
 */
export async function checkPlayerCombinations(sender: number, groups: readonly Group[], value: string): Promise<Map<Group, CombinationCheck>> {
    const results = new Map<Group, CombinationCheck>();
    const targets: { group: Group; stored: StoredCombination }[] = [];
    for (const group of new Set(groups)) {
        const stored = getPadlockSettings(Player, group)?.combination as StoredCombination | undefined;
        // The wearer cannot open a padlock they put on themselves, not even with its combination.
        const selfLocked = sender === Player.MemberNumber && isSelfPlaced(Player, group) && selfSetupEndsAt(Player, group) === null;
        // A single-key padlock opens with its key only.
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
        // Each wrong guess, by the wearer or anyone else, adds the padlock's penalty to its timer.
        penalizeWrongCombination(targets.map(({ group }) => group), sender);
        if (limit.isBlocked(sender)) {
            logPadlockEvent({ kind: "combination_lockout", by: sender, detail: `${Math.ceil(limit.blockedFor(sender) / 60_000)} min` });
        }
    }
    return results;
}

/** Checks a combination against the player's padlock, rate-limited per sender. */
export async function checkPlayerCombination(sender: number, group: Group, value: string): Promise<CombinationCheck> {
    return (await checkPlayerCombinations(sender, [group], value)).get(group) ?? "none";
}

/**
 * Validates an update sent by `sender` for the player's padlock on `group`.
 * @param combinationResults - Combination checks already done for this packet (see
 *   {@link checkPlayerCombinations}); when absent the combination is checked here.
 */
export async function validatePlayerUpdate(
    sender: Character,
    update: PadlockUpdate,
    group: Group,
    combinationResults?: Map<Group, CombinationCheck>
): Promise<UpdateResult> {
    const settings = getPadlockSettings(Player, group);
    const entry = playerLocks()[group];
    if (!settings || !entry || typeof sender.MemberNumber !== "number") return { valid: false };

    let authorized = hasKeyToPadlock(group, sender, Player);
    if (!authorized && typeof update.combinationToUnlock === "string" && update.combinationToUnlock !== "") {
        const result = combinationResults?.get(group) ??
            await checkPlayerCombination(sender.MemberNumber, group, update.combinationToUnlock);
        authorized = result === "ok";
    }

    return sanitizePadlockUpdate(update, {
        authorized,
        strict: modStorage.padlock.strict === true,
        current: { baseLock: settings.baseLock, minimumRole: settings.minimumRole, soleKey: settings.soleKey },
        soleKey: soleKeyPermission(relationshipBetween(sender, Player), sender.MemberNumber === entry.owner),
        canSetRole: (role) => canSetKeyHolderRoleOn(sender, Player, role),
        canUseBaseLock: (baseLock) =>
            canUseBaseLockOn(sender, Player, entry.owner, baseLock) &&
            isBaseLockApplicable(baseLock, wearerLockState(Player)) &&
            isBaseLockAllowedByPlayerRules(sender, baseLock)
    });
}

/** Combination checks for every group `sender` has no key to, counted as one attempt. */
async function checkUpdateCombination(sender: Character, groups: readonly Group[], update: PadlockUpdate): Promise<Map<Group, CombinationCheck>> {
    const value = update.combinationToUnlock;
    if (typeof value !== "string" || value === "" || typeof sender.MemberNumber !== "number") return new Map();
    const locked = groups.filter((group) => playerLocks()[group] && !hasKeyToPadlock(group, sender, Player));
    return locked.length > 0 ? checkPlayerCombinations(sender.MemberNumber, locked, value) : new Map();
}

/** Applies an already validated update, made by member `by`, to the player's padlock on `group` (un-syncs it). */
export async function applyPlayerUpdate(group: Group, update: SanitizedUpdate, by: number): Promise<void> {
    materializeSyncedConfig(group);
    const entry = playerLocks()[group];
    if (!entry) return;
    logPadlockEvent({ kind: "config_changed", group, by });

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
    saveStorage();
}

/** Turns a validated update into a stored config (hashing the combination). */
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
    if (update.penaltyMinutes) config.penaltyMinutes = update.penaltyMinutes;
    if (update.combinationToLock && !isCombinationReset(update.combinationToLock.value)) {
        config.combination = await createStoredCombination(update.combinationToLock.type, update.combinationToLock.value);
    }
    return config;
}

/**
 * Validates `update` for each group (as sent by `sender`) and syncs the groups that accept it.
 * Groups receiving the same validated update share one synced configuration.
 * When the update sets no combination, the stored combination of `inheritFrom` is reused, provided
 * the sender is authorized on that padlock too. Returns the groups whose single key waits for
 * the wearer's consent.
 */
export async function syncPlayerPadlocks(
    sender: Character,
    groups: readonly Group[],
    update: PadlockUpdate,
    inheritFrom?: Group
): Promise<Group[]> {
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
    for (const bucket of buckets) {
        for (const group of bucket.groups) logPadlockEvent({ kind: "config_changed", group, by: sender.MemberNumber });
        const config = await toSyncedConfig(bucket.update);
        if (inherited && !config.combination) config.combination = inherited;
        applySyncedConfig(bucket.groups, config, false);
    }
    if (buckets.length > 0) saveStorage();
    return consent;
}

/** Syncs `groups` of the player with `config` and re-applies their base locks. */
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

/** Removes the player's padlock on `group` and announces why. */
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

/** Standard announcement when someone opens a padlock with its combination. */
export function combinationUnlockMessage(opener: Character): (itemName: string) => string {
    return (itemName) =>
        `${nickname(opener)} unlocks ${nickname(Player)}'s ${itemName}`;
}
