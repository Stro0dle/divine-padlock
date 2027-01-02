import { cloneDeep } from "lodash-es";
import { TIMING } from "@/config";
import { colorsEqual, comparablePropertiesEqual, craftsEqual } from "@/core/items";
import { BaseLock, canPutPadlock, resolveSafeBaseLock } from "@/core/roles";
import { sentOpens, type SentItem } from "@/core/sent";
import type { PadlockSettings } from "@/core/types";
import { modStorage, saveStorage, scheduleSave } from "@/storage";
import { isExternalContext, isSelfSyncSuppressed, restoreCooldown, runInternal } from "../guards";
import { applyEffectiveBaseLock, buildRestoredItem, copyRestoredProperties, ensureValidatedLock, removeGroupFromAppearance, scheduleAppearancePush } from "../lockItem";
import { announce, repeated } from "../announce";
import { groupOf, hasBaseLock, isMarked, lockedBy, mark, unmark } from "../marker";
import { canPutPadlockOn, mayChangeLockedItem, getPadlockSettings, getSavedItemData, hasKeyToPadlock, memberHoldsKeyTo, playerLockGroups, playerLocks, playerSlotLockedFor, registerPadlock, removePadlockEntry, detachFromSync } from "../registry";
import { relationshipWithPlayer, wearerLockState, wornLockOn } from "../relations";
import { clothesChangedSince, putClothesBack, type WornState } from "../worn";
import { trackOnlineTime } from "./onlineTimer";
import { logger } from "@/sdk/log";
import { pulse } from "@/sdk/pulse";
import { nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { t } from "@/i18n";
import { acceptRemotePadlocks, forgetPendingPadlock, isPendingPadlock, registerPendingPadlocks } from "./pendingPadlocks";
import { expireTimers } from "./padlockTimers";
import { expireSlotTimers, putPausedSlotsBack, putSlotsBack, type slotsBeforeChange } from "./slotLock";
import { rememberProtectedClothes, restoreProtectedClothes } from "./outfitLock";

type Group = AssetGroupItemName;

export function loadRemoteBundle(bundle: AppearanceBundle, controller: number): void {
    const keptSlots = (modStorage.padlock.slotLock?.groups ?? []).filter((group) => {
        const worn = InventoryGet(Player, group);
        return !!worn && playerSlotLockedFor(controller, group) && !bundle.some((entry) => entry.Group === group && entry.Name === worn.Asset.Name);
    });
    const guarded = new Set<string>([...playerLockGroups().filter((group) => !memberHoldsKeyTo(group, controller)), ...keptSlots]);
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
        const worn = wornLockOn(Player, settings.baseLock);
        const { intact, lockIntact } = isSlotIntact(current, settings, worn);
        if (intact) continue;
        if (lockIntact) locks[group]!.item = getSavedItemData(current!);
        else if (sentOpens(sent, group, settings.item.name, worn)) removePadlockEntry(group, { kind: "unlocked_key", by: controller });
        else {
            scheduleRestore();
            continue;
        }
        changed = true;
    }
    if (changed) saveStorage();
}

let checking = false;

function isSlotIntact(current: Item | null, settings: PadlockSettings, worn: BaseLock): { intact: boolean; lockIntact: boolean; nameSame: boolean } {
    const saved = settings.item;
    const nameSame = current?.Asset?.Name === saved.name;
    const lockIntact = nameSame && current?.Property?.LockedBy === worn;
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
let reapplyPending = false;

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
    reapplyPending = true;
}

function reclaimable(group: Group, lockMember: number): boolean {
    return Number.isInteger(lockMember) && lockMember !== Player.MemberNumber && !isPendingPadlock(group) &&
        canPutPadlock(modStorage.padlock.putMinimumRole, relationshipWithPlayer(lockMember));
}

function handleUnregisteredLocks(source: Character | null): { changed: Group[]; storageChanged: boolean } {
    const changed: Group[] = [];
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
            changed.push(group);
        } else if (source.IsPlayer()) {
            registerPadlock(group, sourceNumber!);
            const entry = playerLocks()[group];
            if (entry) {
                delete entry.baseLock;
                delete entry.minimumRole;
            }
            if (applyEffectiveBaseLock(group)) changed.push(group);
            storageChanged = true;
        } else {
            registerPadlock(group, Number.isInteger(lockMember) ? lockMember : sourceNumber!);
            storageChanged = true;
        }
    }
    return { changed, storageChanged };
}

type SentOpens = (group: Group, itemName: string, lock: BaseLock) => boolean;

interface CheckRun {
    source: Character | null
    forceRestore: boolean
    selfChange: boolean
    opens?: SentOpens
    locks: ReturnType<typeof playerLocks>
    restored: Group[]
    reappeared: string[]
    storageChanged: boolean
}

function checkSlot(group: Group, run: CheckRun): void {
    const { source, forceRestore, selfChange, opens, locks } = run;
    const settings = getPadlockSettings(Player, group);
    if (!settings) return;
    const current = InventoryGet(Player, group);
    const baseLock = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
    if (settings.baseLock && baseLock !== settings.baseLock) {
        const entry = detachFromSync(group);
        if (entry) entry.baseLock = baseLock;
        run.storageChanged = true;
    }

    const worn = wornLockOn(Player, baseLock);
    const { intact, lockIntact, nameSame } = isSlotIntact(current, settings, worn);
    if (intact) {
        changedByOthers.delete(group);
        return;
    }

    const keyholderChange = source !== null && runsUltimatePadlock(source) &&
        hasKeyToPadlock(group, source, Player) &&
        (lockIntact || (!forceRestore && (!opens || opens(group, settings.item.name, worn))));
    if (keyholderChange) {
        if (lockIntact) locks[group]!.item = getSavedItemData(current!);
        else removePadlockEntry(group, { kind: "unlocked_key", by: source!.MemberNumber });
        changedByOthers.delete(group);
        run.storageChanged = true;
        return;
    }
    if (selfChange && lockIntact && selfChangedSettings(group, current!, settings)) {
        locks[group]!.item = getSavedItemData(current!);
        run.storageChanged = true;
        return;
    }
    if (restoreCooldown.active && !forceRestore) {
        if (!selfChange) changedByOthers.add(group);
        return;
    }

    const restored = restoreSlot(group, settings, current, nameSame, baseLock);
    if (!restored) return;
    changedByOthers.delete(group);
    run.restored.push(group);
    if (!lockIntact) run.reappeared.push(restored.Craft?.Name || restored.Asset.Description);
    run.storageChanged = true;
}

export function checkPadlocks(source: Character | null, forceRestore = false, selfChange = false, opens?: SentOpens): void {
    if (!modStorage.padlock.enabled || checking) return;
    checking = true;
    try {
        runCheck(source, forceRestore, selfChange, opens);
    } finally {
        checking = false;
    }
}

function runCheck(source: Character | null, forceRestore: boolean, selfChange: boolean, opens?: SentOpens): void {
    registerPendingPadlocks();

    const run: CheckRun = { source, forceRestore, selfChange, opens, locks: playerLocks(), restored: [], reappeared: [], storageChanged: false };

    for (const group of playerLockGroups()) {
        try {
            checkSlot(group, run);
        } catch (error) {
            logger.error(`Restore failed on ${group}:`, error);
        }
    }

    const { restored: restoredGroups, reappeared, locks } = run;
    const changedGroups = [...restoredGroups];
    let { storageChanged } = run;
    if (restoredGroups.length > 0 && !forceRestore && ServerPlayerIsInChatRoom()) {
        announceRestores(reappeared);
        recordRestoreTrigger();
    }

    if (!forceRestore) {
        const result = handleUnregisteredLocks(source);
        changedGroups.push(...result.changed);
        storageChanged ||= result.storageChanged;
    }

    if (changedGroups.length > 0) {
        CharacterRefresh(Player, false);
        for (const group of restoredGroups) {
            const refreshed = InventoryGet(Player, group);
            if (refreshed && locks[group]) locks[group]!.item = getSavedItemData(refreshed);
        }
        scheduleAppearancePush(forceRestore ? 900 : 350, changedGroups);
    }
    if (storageChanged) scheduleSave(forceRestore ? 900 : 350);
}

function runsUltimatePadlock(character: Character): boolean {
    return character.IsPlayer() || !!character.UltimatePadlock;
}

export function onPlayerAppearanceChange(source: Character | null, opens?: SentOpens): void {
    if (source?.IsPlayer() && isSelfSyncSuppressed()) return;
    checkPadlocks(source, false, !!source?.IsPlayer(), opens);
}

function announceUndone(key: string, text: string): void {
    if (!ServerPlayerIsInChatRoom()) return;
    announce(key, (times) => t(text, { name: nickname(Player) }) + repeated(times));
    recordRestoreTrigger();
}

export function restoreSlots(kept: ReturnType<typeof slotsBeforeChange>): void {
    if (putSlotsBack(kept)) announceUndone("slots", "room.slot_locked");
}

export function restoreOutfit(state: WornState): void {
    if (!clothesChangedSince(state)) return;
    runInternal(() => putClothesBack(state));
    CharacterRefresh(Player, false);
    scheduleAppearancePush(350, "all");
    announceUndone("outfit", "room.outfit_locked");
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

function watchTampering(): void {
    if (!ServerPlayerIsInChatRoom() || checking || isSelfSyncSuppressed() || !isExternalContext()) return;
    const now = Date.now();
    let restore = false;
    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        if (!settings) continue;
        const item = InventoryGet(Player, group);
        const expected = wornLockOn(Player, settings.baseLock);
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

function reapplyAfterPause(): void {
    if (!reapplyPending || restoreCooldown.active || checking) return;
    reapplyPending = false;
    checkPadlocks(null, true);
    restoreProtectedClothes();
    putPausedSlotsBack();
}

let watchdogStarted = false;

export function startWatchdog(): void {
    if (watchdogStarted) return;
    watchdogStarted = true;
    document.addEventListener("visibilitychange", () => {
        if (document.hidden || !restoredWhileAway || !ServerPlayerIsInChatRoom()) return;
        restoredWhileAway = false;
        checkPadlocks(null, true);
        scheduleAppearancePush(500, "all");
    });
    pulse(() => {
        trackOnlineTime();
        reapplyAfterPause();
        rememberProtectedClothes();
        expireSlotTimers();
        if (playerLockGroups().length === 0) return;
        expireTimers((group) => {
            tamperedSince.delete(group);
            forgetPendingPadlock(group);
        });
        if (!modStorage.padlock.enabled) return;
        watchTampering();
    }, TIMING.watchdogInterval);
}
