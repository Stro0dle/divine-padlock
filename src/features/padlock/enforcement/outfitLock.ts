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

const outfitLockActive = () => playerLockGroups().some((group) => !!getPadlockSettings(Player, group)?.lockOutfit);

function clothesProtected(): boolean {
    const { enabled, clothChangesOff } = modStorage.padlock;
    return !!enabled && (outfitLockActive() || (clothChangesOff === true && playerLockGroups().length > 0));
}

export function rememberProtectedClothes(): void {
    if (restoreCooldown.active && outfitLockActive()) return;
    const padlock = modStorage.padlock;
    if (!clothesProtected()) {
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

// BC drops clothes the player does not own at login. Sent at once: joining a room loads the server's copy.
export function restoreProtectedClothes(): void {
    const saved = modStorage.padlock.outfit;
    if (!Array.isArray(saved) || !clothesProtected()) return;
    if (!runInternal(() => putMissingClothesBack(saved))) return;
    CharacterRefresh(Player, false);
    scheduleAppearancePush(0, "all");
}
