import { modStorage, schedulePersist } from "@/storage";
import { restoreCooldown, runInternal } from "../guards";
import { scheduleAppearancePush } from "../lockItem";
import { getPadlockSettings, playerLockGroups, playerLocks, playerOutfitLockedFor } from "../registry";
import { clothingBundle, putMissingClothesBack, wornState, type WornState } from "../worn";

type Group = AssetGroupItemName;

export function outfitBeforeChange(sourceNumber: unknown, group?: string): WornState | null {
    if (!modStorage.padlock.enabled || restoreCooldown.active) return null;
    if (typeof sourceNumber !== "number" || sourceNumber === Player.MemberNumber) return null;
    if (group && (playerLocks()[group as Group] || AssetGroupGet(Player.AssetFamily, group as AssetGroupName)?.Category === "Item")) return null;
    return playerOutfitLockedFor(sourceNumber) ? wornState() : null;
}

function outfitLockActive(): boolean {
    return !!modStorage.padlock.enabled && playerLockGroups().some((group) => !!getPadlockSettings(Player, group)?.lockOutfit);
}

export function rememberLockedOutfit(): void {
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
    scheduleAppearancePush(900, "all");
}
