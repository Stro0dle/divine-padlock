import { PADLOCK_ASSET_NAME } from "@/config";
import { t } from "@/i18n";
import { findRoomCharacter, nickname } from "@/sdk/characters";
import { sendAction, sendLocal } from "@/sdk/messaging";
import { canPutPadlockOn, isUltimatePadlock, mayChangeLockedItem } from "../registry";
import { batchLock } from "../guards";
import { sendPutPadlocks } from "../network/network";
import { groupOf, lockedBy, mark } from "../marker";
import { BaseLock } from "@/core/roles";
import { saveStorage } from "@/storage";

function freeLockableItems(target: Character): Item[] {
    return target.Appearance.filter((item) =>
        item.Asset.Group.Category === "Item" && item.Asset.AllowLock && !item.Property?.LockedBy);
}

function lockAll(query: string): void {
    const target = findRoomCharacter(query);
    if (!target) return sendLocal(t("dlock.not_found"));
    const allowed = target.IsPlayer() || (target.AllowItem && Player.CanInteract());
    if (!allowed || !canPutPadlockOn(Player, target)) return sendLocal(t("dlock.not_allowed"));

    const items = freeLockableItems(target);
    if (items.length === 0) return sendLocal(t("dlock.nothing"));
    batchLock.run(() => {
        for (const item of items) InventoryLock(target, item, PADLOCK_ASSET_NAME as AssetLockType, Player);
    });
    if (target.IsPlayer()) saveStorage();
    // BC drops the marker on items the sender could not add.
    else if (target.UltimatePadlock) sendPutPadlocks(target, items.map(groupOf));
    ChatRoomCharacterUpdate(target);
    sendAction(t("room.dlock", { name: nickname(Player), target: nickname(target), count: items.length }));
}

export function swappableLocks(target: Character): Item[] {
    if (target.IsPlayer() || !target.UltimatePadlock || !target.AllowItem || !Player.CanInteract() || !canPutPadlockOn(Player, target)) return [];
    return target.Appearance.filter((item) => {
        const lock = lockedBy(item);
        const member = item.Property?.LockMemberNumber;
        return lock !== undefined && lock !== BaseLock.EXCLUSIVE && !isUltimatePadlock(item, target) &&
            (member === undefined || member === Player.MemberNumber) && !InventoryGroupIsBlocked(target, groupOf(item)) &&
            DialogCanUnlock(target, item) && mayChangeLockedItem(target, Player.MemberNumber, item);
    });
}

export function swapLocks(target: Character): number {
    const items = swappableLocks(target);
    if (items.length === 0) return 0;
    for (const item of items) mark(item);
    sendPutPadlocks(target, items.map(groupOf));
    ChatRoomCharacterUpdate(target);
    sendAction(t("room.dlock_swap", { name: nickname(Player), target: nickname(target), count: items.length }));
    return items.length;
}

export function registerLockAllCommand(): void {
    CommandCombine({
        Tag: "dlock",
        get Description() {
            return t("dlock.command_description");
        },
        Action: (text: string) => {
            const query = text.trim().split(/\s+/)[0] ?? "";
            if (!query) return sendLocal(t("dlock.usage"));
            lockAll(query);
        }
    });
}
