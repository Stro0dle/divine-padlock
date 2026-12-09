/**
 * Divine Lockpadlock: a lock that only keyholders can open and that restores itself when
 * removed without a key.
 */
import { BaseLock } from "@/core/roles";
import { modStorage, scheduleSave } from "@/storage";
import { registerAntiCheat } from "./antiCheat";
import { registerPadlockAsset } from "./asset";
import { startTrustedClock } from "./clock";
import { checkPadlocks, startWatchdog } from "./enforcement";
import { registerInspectScreen } from "./inspect";
import { registerIntegrationHooks } from "./integration";
import { startKeyholderProtection } from "./keyholders";
import { applyEffectiveBaseLock, buildRestoredItem, scheduleAppearancePush } from "./lockItem";
import { registerPadlockPackets } from "./network";
import { registerEscapePenalty } from "./penalty";
import { registerStrictControl } from "./strict";
import { registerStrictSafeword } from "./safeword";
import { registerStrictRules } from "./strictRules";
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

export async function loadPadlockFeature(): Promise<void> {
    if (loaded) return;
    if (!(await registerPadlockAsset())) return;
    loaded = true;
    startTrustedClock();

    const { storageChanged, appearanceChanged } = reconcileSavedPadlocks();
    if (appearanceChanged) scheduleAppearancePush(900);
    if (storageChanged) scheduleSave(900);

    registerInspectScreen();
    registerPadlockPackets();
    registerStrictControl();
    registerIntegrationHooks();
    registerAntiCheat();
    registerEscapePenalty();
    registerStrictSafeword();
    registerStrictRules();
    startKeyholderProtection();

    checkPadlocks(Player, true);
    startWatchdog();
}

export { getPadlockSettings, hasKeyToPadlock, isUltimatePadlock } from "./registry";
