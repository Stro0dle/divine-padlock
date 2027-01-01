import { runStep } from "@/sdk/log";
import { modStorage, scheduleSave } from "@/storage";
import { registerAntiCheat } from "./antiCheat/antiCheat";
import { registerHideFriends } from "./integration/hideFriends";
import { registerWceGuards } from "./antiCheat/wce";
import { registerBcxBlock } from "./antiCheat/bcx";
import { registerPadlockAsset } from "./asset";
import { startTrustedClock } from "./clock";
import { checkPadlocks, startWatchdog } from "./enforcement/enforcement";
import { restoreProtectedClothes } from "./enforcement/outfitLock";
import { registerInspectScreen } from "./integration/inspect";
import { registerIntegrationHooks } from "./integration/integration";
import { startKeyholderProtection } from "./keys/keyholders";
import { applyEffectiveBaseLock, buildRestoredItem, scheduleAppearancePush } from "./lockItem";
import { registerPadlockPackets } from "./network/network";
import { registerEscapePenalty } from "./enforcement/penalty";
import { registerStrictControl } from "./strict/strict";
import { registerStrictRemote } from "./strict/strictRemote";
import { registerLockAllCommand } from "./integration/dlock";
import { registerRoomBadge } from "./integration/roomBadge";
import { registerStrictSafeword } from "./strict/safeword";
import { registerCollarLock } from "./strict/collarLock";
import { registerOwnerAbsence } from "./strict/ownerAbsence";
import { registerInteractionsLock } from "./strict/interactionsLock";
import { registerSlotLock } from "./strict/slotLock";
import { registerOwnerSettings } from "./strict/ownerSettings";
import { registerAntiSwitches } from "./strict/antiDeaf";
import { registerCleanseCheck } from "./antiCheat/cleanse";
import { getPadlockSettings, getSavedItemData, playerLockGroups, pruneOrphanedSync, removePadlockEntry } from "./registry";
import { unmark } from "./marker";

let loaded = false;

function reconcileSavedPadlocks(): { storageChanged: boolean; appearanceChanged: boolean } {
    let storageChanged = pruneOrphanedSync();
    let appearanceChanged = false;

    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        if (!settings) continue;
        const item = buildRestoredItem(group, settings.item);
        if (!item) {
            removePadlockEntry(group, { kind: "released_invalid" });
            unmark(InventoryGet(Player, group));
            storageChanged = true;
            continue;
        }
        if (ValidationSanitizeProperties(Player, item)) {
            modStorage.padlock.locks![group]!.item = getSavedItemData(item);
            storageChanged = true;
        }
        if (applyEffectiveBaseLock(group)) {
            storageChanged = true;
            appearanceChanged = true;
        }
    }
    if (pruneOrphanedSync()) storageChanged = true;
    return { storageChanged, appearanceChanged };
}

export async function loadPadlockFeature(): Promise<boolean> {
    if (loaded) return true;
    if (!(await registerPadlockAsset())) return false;
    loaded = true;
    let ok = runStep(startTrustedClock);

    ok = runStep(function reconcile() {
        const { storageChanged, appearanceChanged } = reconcileSavedPadlocks();
        if (appearanceChanged) scheduleAppearancePush(900, "all");
        if (storageChanged) scheduleSave(900);
    }) && ok;

    for (const step of [
        registerInspectScreen,
        registerPadlockPackets,
        registerStrictControl,
        registerStrictRemote,
        registerLockAllCommand,
        registerIntegrationHooks,
        registerRoomBadge,
        registerAntiCheat,
        registerWceGuards,
        registerBcxBlock,
        registerEscapePenalty,
        registerStrictSafeword,
        registerCollarLock,
        registerOwnerAbsence,
        registerOwnerSettings,
        registerInteractionsLock,
        registerAntiSwitches,
        registerSlotLock,
        registerHideFriends,
        registerCleanseCheck,
        startKeyholderProtection
    ]) ok = runStep(step) && ok;

    ok = runStep(function firstCheck() { checkPadlocks(Player, true); }) && ok;
    ok = runStep(restoreProtectedClothes) && ok;
    return runStep(startWatchdog) && ok;
}

