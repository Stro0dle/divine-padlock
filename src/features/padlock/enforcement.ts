import { cloneDeep } from "lodash-es";
import { TIMING } from "@/config";
import { colorsEqual, comparablePropertiesEqual, craftsEqual } from "@/core/items";
import { BaseLock, canPutPadlock, resolveSafeBaseLock } from "@/core/roles";
import { sentOpens, type SentItem } from "@/core/sent";
import type { PadlockSettings } from "@/core/types";
import { modStorage, saveStorage, schedulePersist, scheduleSave } from "@/storage";
import { isExternalContext, isSelfSyncSuppressed, restoreCooldown, runInternal } from "./guards";
import { applyEffectiveBaseLock, buildRestoredItem, copyRestoredProperties, ensureValidatedLock, removeGroupFromAppearance, scheduleAppearancePush } from "./lockItem";
import { announce, repeated } from "./announce";
import { trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { groupOf, hasBaseLock, isMarked, lockedBy, mark, unmark } from "./marker";
import { canPutPadlockOn, mayChangeLockedItem, getPadlockSettings, getSavedItemData, hasKeyToPadlock, memberHoldsKeyTo, playerLockGroups, playerLocks, registerPadlock, removePadlockEntry, playerOutfitLockedFor, detachFromSync } from "./registry";
import { relationshipWithPlayer, wearerLockState } from "./relations";
import { clothesChangedSince, clothingBundle, putClothesBack, putMissingClothesBack, wornState, type WornState } from "./worn";
import { trackOnlineTime } from "./onlineTimer";
import { logger } from "@/sdk/log";
import { pulse } from "@/utils/pulse";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { t } from "@/i18n";

type Group = AssetGroupItemName;

const pendingRemotePadlocks = new Map<Group, { ownerId: number; expiresAt: number }>();

export function expectRemotePadlocks(groups: Group[], ownerId: number): void {
    const expiresAt = Date.now() + TIMING.pendingRemotePadlockTtl;
    for (const group of groups) pendingRemotePadlocks.set(group, { ownerId, expiresAt });
    const registerAll = () => groups.filter((group) => !tryRegisterPendingPadlock(group)).length === 0;
    if (registerAll()) return;
    setTimeout(registerAll, 300);
    setTimeout(registerAll, 1000);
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
    if (!item || !hasBaseLock(item) || (lockMember && lockMember !== pending.ownerId) || !mayChangeLockedItem(Player, pending.ownerId, item)) return false;
    mark(item);
    pendingRemotePadlocks.delete(group);
    registerPadlock(group, pending.ownerId);
    saveStorage();
    return true;
}

export function forgetPendingPadlock(group: Group): void {
    pendingRemotePadlocks.delete(group);
}

export function loadRemoteBundle(bundle: AppearanceBundle, controller: number): void {
    const guarded = new Set<string>(playerLockGroups().filter((group) => !memberHoldsKeyTo(group, controller)));
    const kept = guarded.size === 0 ? bundle : [
        ...bundle.filter((entry) => !guarded.has(entry.Group)),
        ...ServerAppearanceBundle(Player.Appearance).filter((entry) => guarded.has(entry.Group))
    ];
    runInternal(() => ServerAppearanceLoadFromBundle(Player, Player.AssetFamily, kept, controller));
    acceptKeyholderChanges(controller, bundle);
    acceptRemotePadlocks(controller);
}

function acceptKeyholderChanges(controller: number, sent: readonly SentItem[]): void {
    const locks = playerLocks();
    let changed = false;
    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        if (!settings || !memberHoldsKeyTo(group, controller)) continue;
        const current = InventoryGet(Player, group);
        const baseLock = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
        const { intact, lockIntact } = isSlotIntact(current, settings, baseLock);
        if (intact) continue;
        if (lockIntact) locks[group]!.item = getSavedItemData(current!);
        else if (sentOpens(sent, group, settings.item.name, baseLock)) removePadlockEntry(group, { kind: "unlocked_key", by: controller });
        else {
            scheduleRestore();
            continue;
        }
        changed = true;
    }
    if (changed) saveStorage();
}

function acceptRemotePadlocks(controller: number): void {
    if (!modStorage.padlock.enabled) return;
    const allowed = canPutPadlock(modStorage.padlock.putMinimumRole, relationshipWithPlayer(controller));
    const locks = playerLocks();
    let changed = false;
    for (const item of Player.Appearance) {
        if (!isMarked(item) || !hasBaseLock(item)) continue;
        const group = groupOf(item);
        if (locks[group]) continue;
        const lockMember = Number(item.Property?.LockMemberNumber);
        if (allowed && (!Number.isInteger(lockMember) || lockMember === controller)) {
            registerPadlock(group, controller);
        } else {
            unmark(item);
            runInternal(() => InventoryUnlock(Player, group));
        }
        changed = true;
    }
    if (changed) saveStorage();
}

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

const changedByOthers = new Set<Group>();

function selfChangedSettings(group: Group, current: Item, settings: PadlockSettings): boolean {
    if (changedByOthers.has(group) || CurrentCharacter?.IsPlayer()) return false;
    return craftsEqual(current.Craft, settings.item.craft) && colorsEqual(current.Color, settings.item.color);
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

const RELOCK_ANNOUNCE_GAP = 5 * 60_000;
const relockAnnounced = new Map<string, number>();

let restoredWhileAway = false;
let reapplyAfterPause = false;

const isAway = (): boolean => document.hidden || InventoryGet(Player, "Emoticon")?.Property?.Expression === "Afk";

function announceRestores(itemNames: string[]): void {
    if (isAway()) {
        restoredWhileAway = true;
        return;
    }
    const now = Date.now();
    const fresh = itemNames.filter((name) => now - (relockAnnounced.get(name) ?? 0) >= RELOCK_ANNOUNCE_GAP);
    if (fresh.length === 0) return;
    for (const name of fresh) relockAnnounced.set(name, now);
    sendAction(t(fresh.length === 1 ? "room.relocked_one" : "room.relocked_many", { name: nickname(Player), items: fresh.join(", ") }));
}

function recordRestoreTrigger(): void {
    if (!restoreCooldown.recordTrigger()) return;
    const minutes = Math.round(TIMING.cooldownDuration / 60_000);
    sendAction(t("room.paused", { name: nickname(Player), minutes }));
    reapplyAfterPause = true;
}

function reclaimable(group: Group, lockMember: number): boolean {
    return Number.isInteger(lockMember) && lockMember !== Player.MemberNumber && !pendingRemotePadlocks.has(group) &&
        canPutPadlock(modStorage.padlock.putMinimumRole, relationshipWithPlayer(lockMember));
}

function handleUnregisteredLocks(source: Character | null): { appearanceChanged: boolean; storageChanged: boolean } {
    let appearanceChanged = false;
    let storageChanged = false;
    const locks = playerLocks();
    for (const item of Player.Appearance) {
        if (!isMarked(item) || !hasBaseLock(item)) continue;
        const group = groupOf(item);
        if (locks[group]) continue;
        const lockMember = Number(item.Property?.LockMemberNumber);
        if ((!source || source.IsPlayer()) && reclaimable(group, lockMember)) {
            registerPadlock(group, lockMember);
            storageChanged = true;
            continue;
        }
        const sourceNumber = source?.MemberNumber;
        const sourceMatches = typeof sourceNumber === "number" &&
            (source!.IsPlayer() || !Number.isInteger(lockMember) || lockMember === sourceNumber);
        if (!source || !sourceMatches || !canPutPadlockOn(source, Player) ||
            (!source.IsPlayer() && !mayChangeLockedItem(Player, sourceNumber!, item))) {
            unmark(item);
            if (lockedBy(item) === BaseLock.EXCLUSIVE) runInternal(() => InventoryUnlock(Player, group));
            appearanceChanged = true;
        } else if (source.IsPlayer()) {
            registerPadlock(group, sourceNumber!);
            const entry = playerLocks()[group];
            if (entry) {
                delete entry.baseLock;
                delete entry.minimumRole;
            }
            if (applyEffectiveBaseLock(group)) appearanceChanged = true;
            storageChanged = true;
        } else {
            registerPadlock(group, Number.isInteger(lockMember) ? lockMember : sourceNumber!);
            storageChanged = true;
        }
    }
    return { appearanceChanged, storageChanged };
}

export type SentOpens = (group: Group, itemName: string, lock: BaseLock) => boolean;

export function checkPadlocks(source: Character | null, forceRestore = false, selfChange = false, opens?: SentOpens): void {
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
            try {
                const settings = getPadlockSettings(Player, group);
                if (!settings) continue;
                const current = InventoryGet(Player, group);
                const baseLock = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
                if (settings.baseLock && baseLock !== settings.baseLock) {
                    const entry = detachFromSync(group);
                    if (entry) entry.baseLock = baseLock;
                    storageChanged = true;
                }

                const { intact, lockIntact, nameSame } = isSlotIntact(current, settings, baseLock);
                if (intact) {
                    changedByOthers.delete(group);
                    continue;
                }

                const keyholderChange = source !== null && runsUltimatePadlock(source) &&
                    hasKeyToPadlock(group, source, Player) &&
                    (lockIntact || (!forceRestore && (!opens || opens(group, settings.item.name, baseLock))));
                if (keyholderChange) {
                    if (lockIntact) locks[group]!.item = getSavedItemData(current!);
                    else removePadlockEntry(group, { kind: "unlocked_key", by: source!.MemberNumber });
                    changedByOthers.delete(group);
                    storageChanged = true;
                    continue;
                }
                if (selfChange && lockIntact && selfChangedSettings(group, current!, settings)) {
                    locks[group]!.item = getSavedItemData(current!);
                    storageChanged = true;
                    continue;
                }
                if (restoreCooldown.active && !forceRestore) {
                    if (!selfChange) changedByOthers.add(group);
                    continue;
                }

                const restored = restoreSlot(group, settings, current, nameSame, baseLock);
                if (!restored) continue;
                changedByOthers.delete(group);
                restoredGroups.push(group);
                if (!lockIntact) reappeared.push(restored.Craft?.Name || restored.Asset.Description);
                appearanceChanged = true;
                storageChanged = true;
            } catch (error) {
                logger.error(`Restore failed on ${group}:`, error);
            }
        }

        if (restoredGroups.length > 0 && !forceRestore && ServerPlayerIsInChatRoom()) {
            announceRestores(reappeared);
            recordRestoreTrigger();
        }
        for (const group of restoredGroups) {
            logPadlockEvent({ kind: "restored", group, by: source && !source.IsPlayer() ? source.MemberNumber : undefined });
        }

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

export function onPlayerAppearanceChange(source: Character | null, opens?: SentOpens): void {
    if (source?.IsPlayer() && isSelfSyncSuppressed()) return;
    checkPadlocks(source, false, !!source?.IsPlayer(), opens);
}

export function outfitBeforeChange(sourceNumber: unknown, group?: string): WornState | null {
    if (!modStorage.padlock.enabled || restoreCooldown.active) return null;
    if (typeof sourceNumber !== "number" || sourceNumber === Player.MemberNumber) return null;
    if (group && (playerLocks()[group as Group] || AssetGroupGet(Player.AssetFamily, group as AssetGroupName)?.Category === "Item")) return null;
    return playerOutfitLockedFor(sourceNumber) ? wornState() : null;
}

export function restoreOutfit(state: WornState): boolean {
    if (!clothesChangedSince(state)) return false;
    runInternal(() => putClothesBack(state));
    CharacterRefresh(Player, false);
    scheduleAppearancePush(350);
    if (!ServerPlayerIsInChatRoom()) return true;
    announce("outfit", (times) => t("room.outfit_locked", { name: nickname(Player) }) + repeated(times));
    recordRestoreTrigger();
    return true;
}

function outfitLockActive(): boolean {
    return !!modStorage.padlock.enabled && playerLockGroups().some((group) => !!getPadlockSettings(Player, group)?.lockOutfit);
}

function rememberLockedOutfit(): void {
    const padlock = modStorage.padlock;
    if (!outfitLockActive()) {
        if (!padlock.outfit) return;
        delete padlock.outfit;
        schedulePersist();
        return;
    }
    const clothes = clothingBundle();
    if (JSON.stringify(clothes) === JSON.stringify(padlock.outfit)) return;
    padlock.outfit = clothes;
    schedulePersist();
}

export function restoreLockedOutfit(): void {
    const saved = modStorage.padlock.outfit;
    if (!Array.isArray(saved) || !outfitLockActive()) return;
    if (!runInternal(() => putMissingClothesBack(saved))) return;
    CharacterRefresh(Player, false);
    scheduleAppearancePush(900);
}

let restoreQueued = false;

export function scheduleRestore(): void {
    if (restoreQueued) return;
    restoreQueued = true;
    setTimeout(() => {
        restoreQueued = false;
        checkPadlocks(null, false);
    }, 0);
}

const tamperedSince = new Map<Group, number>();

const UNLOCK_ANNOUNCE_DELAY_MS = 2_000;
let unlockedNames: string[] = [];
let removedNames: string[] = [];
let announceTimer: ReturnType<typeof setTimeout> | undefined;

function announceUnlocked(name: string, removed: boolean): void {
    (removed ? removedNames : unlockedNames).push(name);
    if (announceTimer !== undefined) return;
    announceTimer = setTimeout(() => {
        announceTimer = undefined;
        const who = nickname(Player);
        for (const [names, key] of [[unlockedNames, "unlocked"], [removedNames, "fell_off"]] as const) {
            if (names.length === 0) continue;
            sendAction(t(names.length === 1 ? `room.${key}_one` : `room.${key}_many`, { name: who, items: names.join(", ") }));
        }
        unlockedNames = [];
        removedNames = [];
    }, UNLOCK_ANNOUNCE_DELAY_MS);
}

function expireTimers(): void {
    const now = trustedNow();
    if (now === null) return;
    let unlocked = false;
    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        const unlockTime = settings?.unlockTime;
        const item = InventoryGet(Player, group);
        if (!item || !unlockTime || new Date(unlockTime).getTime() > now) continue;
        if (settings.onlineTimer && !ServerIsConnected) continue;
        const remove = !!settings.removeOnTimer;
        announceUnlocked(itemDisplayName(item), remove);
        removePadlockEntry(group, { kind: "unlocked_timer" });
        tamperedSince.delete(group);
        forgetPendingPadlock(group);
        runInternal(() => remove ? InventoryRemove(Player, group, false) : InventoryUnlock(Player, group));
        unlocked = true;
    }
    if (unlocked) {
        scheduleSave(250);
        scheduleAppearancePush(250);
    }
}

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
        else if (now - since >= (restoreCooldown.active ? TIMING.pausedRestoreDelay : TIMING.watchdogGracePeriod)) {
            tamperedSince.delete(group);
            restore = true;
        }
    }
    if (restore) checkPadlocks(null, restoreCooldown.active);
}

let watchdogStarted = false;

export function startWatchdog(): void {
    if (watchdogStarted) return;
    watchdogStarted = true;
    document.addEventListener("visibilitychange", () => {
        if (document.hidden || !restoredWhileAway || !ServerPlayerIsInChatRoom()) return;
        restoredWhileAway = false;
        checkPadlocks(null, true);
        scheduleAppearancePush(500);
    });
    pulse(() => {
        trackOnlineTime();
        if (!restoreCooldown.active) rememberLockedOutfit();
        if (playerLockGroups().length === 0) return;
        expireTimers();
        if (!modStorage.padlock.enabled) return;
        if (reapplyAfterPause && !restoreCooldown.active && !checking) {
            reapplyAfterPause = false;
            checkPadlocks(null, true);
            restoreLockedOutfit();
        }
        watchTampering();
    }, TIMING.watchdogInterval);
}
