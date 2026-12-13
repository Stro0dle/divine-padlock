import { BaseLock } from "@/core/roles";
import { runStep } from "@/sdk/log";
import { modStorage, scheduleSave } from "@/storage";
import { registerAntiCheat } from "./antiCheat";
import { registerWceGuards } from "./wce";
import { registerBcxBlock } from "./bcx";
import { registerPadlockAsset } from "./asset";
import { startTrustedClock } from "./clock";
import { checkPadlocks, restoreLockedOutfit, startWatchdog } from "./enforcement";
import { registerInspectScreen } from "./inspect";
import { registerIntegrationHooks } from "./integration";
import { startKeyholderProtection } from "./keyholders";
import { applyEffectiveBaseLock, buildRestoredItem, scheduleAppearancePush } from "./lockItem";
import { registerPadlockPackets } from "./network";
import { registerEscapePenalty } from "./penalty";
import { registerStrictControl } from "./strict";
import { registerStrictRemote } from "./strictRemote";
import { registerLockAllCommand } from "./dlock";
import { registerRoomBadge } from "./roomBadge";
import { registerStrictSafeword } from "./safeword";
import { registerCollarLock } from "./collarLock";
import { registerOwnerSettings } from "./ownerSettings";
import { registerAntiSwitches } from "./antiDeaf";
import { getPadlockSettings, getSavedItemData, playerLockGroups, pruneOrphanedSync, removePadlockEntry } from "./registry";
import { wearerLockState } from "./relations";

let loaded = false;

/** Drops padlocks that can no longer exist and re-validates the saved items. */
function reconcileSavedPadlocks(): { storageChanged: boolean; appearanceChanged: boolean } {
    let storageChanged = pruneOrphanedSync();
    let appearanceChanged = false;
    const wearer = wearerLockState(Player);

    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        if (!settings) continue;
        const orphanedBaseLock =
            (settings.baseLock === BaseLock.LOVERS && !wearer.hasLovers) ||
            (settings.baseLock === BaseLock.OWNER && !wearer.isOwned);
        const item = buildRestoredItem(group, settings.item);
        if (orphanedBaseLock || !item) {
            removePadlockEntry(group, { kind: "released_invalid" });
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

/** False if a step failed. */
export async function loadPadlockFeature(): Promise<boolean> {
    if (loaded) return true;
    if (!(await registerPadlockAsset())) return false;
    loaded = true;
    let ok = runStep(startTrustedClock);

    ok = runStep(function reconcile() {
        const { storageChanged, appearanceChanged } = reconcileSavedPadlocks();
        if (appearanceChanged) scheduleAppearancePush(900);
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
        registerOwnerSettings,
        registerAntiSwitches,
        startKeyholderProtection
    ]) ok = runStep(step) && ok;

    ok = runStep(function firstCheck() { checkPadlocks(Player, true); }) && ok;
    // Before the watchdog overwrites the saved outfit.
    ok = runStep(restoreLockedOutfit) && ok;
    return runStep(startWatchdog) && ok;
}

export { getPadlockSettings, hasKeyToPadlock, isUltimatePadlock } from "./registry";
