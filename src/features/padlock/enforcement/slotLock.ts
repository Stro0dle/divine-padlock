import { withoutSlots } from "@/core/slotLock";
import { timerEnd } from "@/core/timerRules";
import { t } from "@/i18n";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { modStorage, scheduleSave } from "@/storage";
import { chatNotice } from "../chatNotice";
import { trustedNow } from "../clock";
import { restoreCooldown, runInternal } from "../guards";
import { scheduleAppearancePush } from "../lockItem";
import { playerSlotLockedFor, slotHeld } from "../registry";
import { slotNames } from "../slotNames";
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

function endedSlots(): Group[] {
    const now = trustedNow();
    const { groups = [], timers = {} } = modStorage.padlock.slotLock ?? {};
    if (now === null) return [];
    return groups.filter((group) => {
        const timer = timers[group];
        const end = timer ? timerEnd(timer) : null;
        return end !== null && end <= now && (!timer!.onlineTimer || ServerIsConnected);
    });
}

const fallsOff = (group: Group): boolean => {
    const worn = InventoryGet(Player, group);
    return !!worn && slotHeld(Player, group) && !!modStorage.padlock.slotLock!.timers![group]!.removeOnTimer && !worn.Property?.LockedBy;
};

export function expireSlotTimers(): void {
    const ended = endedSlots();
    if (ended.length === 0) return;
    const { padlock } = modStorage;
    const lock = padlock.slotLock!;
    const held = ended.some((group) => slotHeld(Player, group) && InventoryGet(Player, group));
    const removed = ended.filter(fallsOff);
    const items = removed.map((group) => itemDisplayName(InventoryGet(Player, group))).join(", ");
    const left = withoutSlots(lock, ended);
    if (left.groups.length > 0) padlock.slotLock = { ...left, ...(lock.by && { by: lock.by }) };
    else delete padlock.slotLock;
    for (const group of ended) lostDuringPause.delete(group);
    if (removed.length > 0) {
        runInternal(() => removed.forEach((group) => InventoryRemove(Player, group, false)));
        scheduleAppearancePush(250, removed);
    }
    scheduleSave(250);
    const tell = held && ServerPlayerIsInChatRoom() ? sendAction : chatNotice;
    const name = nickname(Player);
    const freed = ended.filter((group) => !removed.includes(group));
    if (freed.length > 0) tell(t("room.slots_freed", { name, slots: slotNames(freed) }));
    if (items) tell(t("room.slots_fell_off", { name, items }));
}
