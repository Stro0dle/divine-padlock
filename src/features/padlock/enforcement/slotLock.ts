import { modStorage } from "@/storage";
import { restoreCooldown, runInternal } from "../guards";
import { scheduleAppearancePush } from "../lockItem";
import { playerSlotLockedFor, slotHeld } from "../registry";
import { copyItem } from "../worn";

type Group = AssetGroupItemName;
type KeptItems = ReadonlyMap<Group, Item>;

const lostDuringPause = new Map<Group, Item>();

export function slotsBeforeChange(sourceNumber: unknown): KeptItems {
    const kept = new Map<Group, Item>();
    if (typeof sourceNumber !== "number" || sourceNumber === Player.MemberNumber) return kept;
    for (const group of modStorage.padlock.slotLock?.groups ?? []) {
        const worn = InventoryGet(Player, group);
        if (!playerSlotLockedFor(sourceNumber, group)) lostDuringPause.delete(group);
        else if (worn) kept.set(group, copyItem(worn));
    }
    return kept;
}

export function putSlotsBack(kept: KeptItems): boolean {
    const lost = [...kept].filter(([group, item]) => slotHeld(Player, group) && InventoryGet(Player, group)?.Asset.Name !== item.Asset.Name);
    if (lost.length === 0) return false;
    if (restoreCooldown.active) {
        for (const [group, item] of lost) if (!lostDuringPause.has(group)) lostDuringPause.set(group, item);
        return false;
    }
    const groups = lost.map(([group]) => group);
    runInternal(() => {
        Player.Appearance = [...Player.Appearance.filter((item) => !groups.includes(item.Asset.Group.Name as Group)), ...lost.map(([, item]) => item)];
        CharacterRefresh(Player, false);
    });
    scheduleAppearancePush(350, groups);
    return true;
}

export function putPausedSlotsBack(): void {
    const kept = new Map(lostDuringPause);
    lostDuringPause.clear();
    putSlotsBack(kept);
}

export const forgetPausedSlots = (): void => lostDuringPause.clear();
