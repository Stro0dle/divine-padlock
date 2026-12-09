/**
 * Enforcement loop: whenever the player's appearance changes, every padlocked slot is compared
 * with its saved item. Changes made by a keyholder are accepted; anything else is restored.
 * Also handles unlock timers and a watchdog for silent in-memory tampering.
 */
import { cloneDeep } from "lodash-es";
import { TIMING } from "@/config";
import { colorsEqual, comparablePropertiesEqual, craftsEqual } from "@/core/items";
import { resolveSafeBaseLock, type BaseLock } from "@/core/roles";
import type { PadlockSettings } from "@/core/types";
import { modStorage, saveStorage, scheduleSave } from "@/storage";
import { isExternalContext, isSelfSyncSuppressed, restoreCooldown, runInternal } from "./guards";
import {
    buildRestoredItem,
    copyRestoredProperties,
    ensureValidatedLock,
    removeGroupFromAppearance,
    scheduleAppearancePush
} from "./lockItem";
import { trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { groupOf, hasBaseLock, isMarked, mark, unmark } from "./marker";
import {
    canPutPadlockOn,
    getPadlockSettings,
    getSavedItemData,
    hasKeyToPadlock,
    playerLockGroups,
    playerLocks,
    registerPadlock,
    removePadlockEntry,
    unsyncGroups
} from "./registry";
import { wearerLockState } from "./relations";
import { logger } from "@/sdk/log";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";

type Group = AssetGroupItemName;

/* ------------------------- remotely applied padlocks ------------------------- */

const pendingRemotePadlocks = new Map<Group, { ownerId: number; expiresAt: number }>();

/**
 * Another player told us they put a padlock on `group`. The item update may arrive before or
 * after that message, so the request is kept for a short while and retried.
 */
export function expectRemotePadlock(group: Group, ownerId: number): void {
    pendingRemotePadlocks.set(group, { ownerId, expiresAt: Date.now() + TIMING.pendingRemotePadlockTtl });
    if (!tryRegisterPendingPadlock(group)) {
        setTimeout(() => tryRegisterPendingPadlock(group), 300);
        setTimeout(() => tryRegisterPendingPadlock(group), 1000);
    }
}

function tryRegisterPendingPadlock(group: Group): boolean {
    const pending = pendingRemotePadlocks.get(group);
    if (!pending) return false;
    if (Date.now() > pending.expiresAt || playerLocks()[group]) {
        pendingRemotePadlocks.delete(group);
        return false;
    }
    const item = InventoryGet(Player, group);
    const lockMember = item?.Property?.LockMemberNumber;
    if (!item || !hasBaseLock(item) || (lockMember && lockMember !== pending.ownerId)) return false;
    mark(item);
    pendingRemotePadlocks.delete(group);
    registerPadlock(group, pending.ownerId);
    saveStorage();
    return true;
}

export function forgetPendingPadlock(group: Group): void {
    pendingRemotePadlocks.delete(group);
}

/* ------------------------------ restore loop ------------------------------ */

let checking = false;

function isSlotIntact(current: Item | null, settings: PadlockSettings, baseLock: BaseLock): { intact: boolean; lockIntact: boolean; nameSame: boolean } {
    const saved = settings.item;
    const nameSame = current?.Asset?.Name === saved.name;
    const lockIntact = nameSame && current?.Property?.LockedBy === baseLock;
    if (!current || !lockIntact) return { intact: false, lockIntact, nameSame };
    mark(current);
    const intact =
        colorsEqual(current.Color, saved.color) &&
        craftsEqual(current.Craft, saved.craft) &&
        comparablePropertiesEqual(ItemPropertiesCompress(current), saved.property);
    return { intact, lockIntact, nameSame };
}

function restoreSlot(group: Group, settings: PadlockSettings, current: Item | null, nameSame: boolean, baseLock: BaseLock): Item | null {
    const saved = settings.item;
    const asset = AssetGet(Player.AssetFamily, group, saved.name);
    if (!asset) {
        logger.warn(`Cannot restore ${saved.name}: asset not found`);
        return null;
    }

    let restored: Item | null;
    const template = buildRestoredItem(group, saved);
    if (template) {
        baseLock = ensureValidatedLock(template, group, settings.owner, baseLock);
        ValidationSanitizeProperties(Player, template);
        baseLock = ensureValidatedLock(template, group, settings.owner, baseLock);
        if (nameSame && current) {
            if (saved.color) current.Color = cloneDeep(saved.color);
            if (saved.craft) current.Craft = cloneDeep(saved.craft) as CraftingItem;
            else delete current.Craft;
            copyRestoredProperties(current, template);
            ensureValidatedLock(current, group, settings.owner, baseLock);
            restored = current;
        } else {
            removeGroupFromAppearance(group);
            Player.Appearance.push(template);
            restored = template;
        }
    } else {
        removeGroupFromAppearance(group);
        restored = runInternal(() => InventoryWear(
            Player, saved.name, group, saved.color, asset.Difficulty, Player.MemberNumber, saved.craft as CraftingItem, false
        ));
        if (!restored) return null;
        baseLock = ensureValidatedLock(restored, group, settings.owner, baseLock);
        ValidationSanitizeProperties(Player, restored);
        ensureValidatedLock(restored, group, settings.owner, baseLock);
    }

    if (restored.Asset?.Name !== saved.name) {
        logger.warn(`Refusing to overwrite ${saved.name} with ${restored.Asset?.Name} on ${group}`);
        return null;
    }
    return restored;
}

function announceRestores(itemNames: string[]): void {
    if (itemNames.length === 0) return;
    const who = nickname(Player);
    sendAction(itemNames.length === 1
        ? `The Divine Lockpadlock snaps back onto ${who}'s ${itemNames[0]}`
        : `The Divine Lockpadlocks snap back onto ${who}'s ${itemNames.join(", ")}`);
}

function recordRestoreTrigger(): void {
    if (!restoreCooldown.recordTrigger()) return;
    const minutes = Math.round(TIMING.cooldownDuration / 60_000);
    sendAction(
        `Divine Lockpadlock pauses for ${minutes} minutes: something keeps fighting it. A keyholder should take the conflicting padlock off; if this repeats, another mod is interfering.`
    );
    setTimeout(() => checkPadlocks(Player, false), restoreCooldown.remaining);
}

/** Unregistered marked locks: register them if `source` was allowed to put them, otherwise remove them. */
function handleUnregisteredLocks(source: Character | null): { appearanceChanged: boolean; storageChanged: boolean } {
    let appearanceChanged = false;
    let storageChanged = false;
    const locks = playerLocks();
    for (const item of Player.Appearance) {
        if (!isMarked(item) || !hasBaseLock(item)) continue;
        const group = groupOf(item);
        if (locks[group]) continue;
        const lockMember = Number(item.Property?.LockMemberNumber);
        const sourceNumber = source?.MemberNumber;
        const sourceMatches = typeof sourceNumber === "number" &&
            (source!.IsPlayer() || !Number.isInteger(lockMember) || lockMember === sourceNumber);
        if (!source || !sourceMatches || restoreCooldown.active || !canPutPadlockOn(source, Player)) {
            unmark(item);
            runInternal(() => InventoryUnlock(Player, group));
            appearanceChanged = true;
        } else {
            registerPadlock(group, Number.isInteger(lockMember) ? lockMember : sourceNumber!);
            storageChanged = true;
        }
    }
    return { appearanceChanged, storageChanged };
}

/**
 * Checks every padlocked slot of the player.
 * @param source - Character who caused the change (`null` when unknown).
 * @param forceRestore - Boot / room sync: never accept changes nor register unknown locks.
 */
export function checkPadlocks(source: Character | null, forceRestore = false): void {
    if (!modStorage.padlock.enabled || checking) return;
    checking = true;
    try {
        for (const group of [...pendingRemotePadlocks.keys()]) tryRegisterPendingPadlock(group);

        let appearanceChanged = false;
        let storageChanged = false;
        const restoredGroups: Group[] = [];
        const reappeared: string[] = [];
        const locks = playerLocks();

        for (const group of playerLockGroups()) {
            const settings = getPadlockSettings(Player, group);
            if (!settings) continue;
            const current = InventoryGet(Player, group);
            const baseLock = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
            if (settings.baseLock && baseLock !== settings.baseLock) {
                locks[group]!.baseLock = baseLock;
                unsyncGroups([group]);
                storageChanged = true;
            }

            const { intact, lockIntact, nameSame } = isSlotIntact(current, settings, baseLock);
            if (intact) continue;

            // Only a keyholder running Divine Lockpadlock (or the player) can open it: someone without the
            // mod who removes the item, even with the right role, gets it put back.
            const keyholderChange = source !== null && runsUltimatePadlock(source) &&
                hasKeyToPadlock(group, source, Player) && (!forceRestore || lockIntact);
            if (keyholderChange) {
                if (lockIntact) locks[group]!.item = getSavedItemData(current!);
                else removePadlockEntry(group, { kind: "unlocked_key", by: source!.MemberNumber });
                storageChanged = true;
                continue;
            }
            if (restoreCooldown.active) continue;

            const restored = restoreSlot(group, settings, current, nameSame, baseLock);
            if (!restored) continue;
            restoredGroups.push(group);
            if (!lockIntact) reappeared.push(restored.Craft?.Name || restored.Asset.Description);
            appearanceChanged = true;
            storageChanged = true;
        }

        if (restoredGroups.length > 0 && !forceRestore && ServerPlayerIsInChatRoom()) {
            announceRestores(reappeared);
            recordRestoreTrigger();
        }
        for (const group of restoredGroups) {
            logPadlockEvent({ kind: "restored", group, by: source && !source.IsPlayer() ? source.MemberNumber : undefined });
        }

        // Never auto-register locks during boot / room sync: stale flags must not create padlocks.
        if (!forceRestore) {
            const result = handleUnregisteredLocks(source);
            appearanceChanged ||= result.appearanceChanged;
            storageChanged ||= result.storageChanged;
        }

        if (appearanceChanged) {
            CharacterRefresh(Player, false);
            for (const group of restoredGroups) {
                const refreshed = InventoryGet(Player, group);
                if (refreshed && locks[group]) locks[group]!.item = getSavedItemData(refreshed);
            }
            scheduleAppearancePush(forceRestore ? 900 : 350);
        }
        if (storageChanged) scheduleSave(forceRestore ? 900 : 350);
    } finally {
        checking = false;
    }
}

function runsUltimatePadlock(character: Character): boolean {
    return character.IsPlayer() || !!character.UltimatePadlock;
}

/** Reacts to a change of the player's appearance caused by `source`. */
export function onPlayerAppearanceChange(source: Character | null): void {
    if (source?.IsPlayer() && isSelfSyncSuppressed()) return;
    checkPadlocks(source, false);
}

/** Restores asynchronously (used from hooks that must return first). */
export function scheduleRestore(): void {
    setTimeout(() => checkPadlocks(null, false), 0);
}

/* --------------------------- timers and watchdog --------------------------- */

const tamperedSince = new Map<Group, number>();

function expireTimers(): void {
    // Fail closed: with no trusted time, timers wait (changing the PC date must not open them).
    const now = trustedNow();
    if (now === null) return;
    let unlocked = false;
    for (const group of playerLockGroups()) {
        const unlockTime = getPadlockSettings(Player, group)?.unlockTime;
        const item = InventoryGet(Player, group);
        if (!item || !unlockTime || new Date(unlockTime).getTime() > now) continue;
        sendAction(`Time is up: the Divine Lockpadlock on ${nickname(Player)}'s ${itemDisplayName(item)} clicks open`);
        removePadlockEntry(group, { kind: "unlocked_timer" });
        tamperedSince.delete(group);
        forgetPendingPadlock(group);
        runInternal(() => InventoryUnlock(Player, group));
        unlocked = true;
    }
    if (unlocked) {
        scheduleSave(250);
        scheduleAppearancePush(250);
    }
}

/** Catches silent in-memory tampering (direct `Appearance` edits by cheat mods). */
function watchTampering(): void {
    if (!ServerPlayerIsInChatRoom() || checking || isSelfSyncSuppressed() || !isExternalContext()) return;
    const now = Date.now();
    let restore = false;
    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        if (!settings) continue;
        const item = InventoryGet(Player, group);
        const expected = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
        const tampered = !item || item.Asset?.Name !== settings.item.name || item.Property?.LockedBy !== expected;
        if (!tampered) {
            tamperedSince.delete(group);
            continue;
        }
        const since = tamperedSince.get(group);
        if (since === undefined) tamperedSince.set(group, now);
        else if (now - since >= TIMING.watchdogGracePeriod) {
            tamperedSince.delete(group);
            restore = true;
        }
    }
    if (restore) checkPadlocks(null, false);
}

let watchdogTimer: ReturnType<typeof setInterval> | null = null;

export function startWatchdog(): void {
    if (watchdogTimer !== null) return;
    watchdogTimer = setInterval(() => {
        if (restoreCooldown.active || playerLockGroups().length === 0) return;
        // Timers expire even when the feature is disabled, otherwise a timed padlock would never open.
        expireTimers();
        if (modStorage.padlock.enabled) watchTampering();
    }, TIMING.watchdogInterval);
}
