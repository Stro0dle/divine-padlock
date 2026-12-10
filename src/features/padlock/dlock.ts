/** /dlock: Divine Padlock on every free lockable item. */
import { PADLOCK_ASSET_NAME } from "@/config";
import { t } from "@/i18n";
import { findRoomCharacter, nickname } from "@/sdk/characters";
import { sendAction, sendLocal } from "@/sdk/messaging";
import { canPutPadlockOn } from "./registry";

/** Lockable by hand through the item menu. */
function freeLockableItems(target: Character): Item[] {
    return target.Appearance.filter((item) =>
        item.Asset.Group.Category === "Item" &&
        !item.Property?.LockedBy &&
        !InventoryItemHasEffect(item, "Lock", true) &&
        InventoryDoesItemAllowLock(item) &&
        !InventoryGroupIsBlocked(target, item.Asset.Group.Name as AssetGroupItemName));
}

function lockAll(query: string): void {
    const target = findRoomCharacter(query);
    if (!target) return sendLocal(t("dlock.not_found"));
    const reachable = target.IsPlayer() || target.AllowItem;
    if (!reachable || !Player.CanInteract() || !canPutPadlockOn(Player, target)) return sendLocal(t("dlock.not_allowed"));

    const items = freeLockableItems(target);
    if (items.length === 0) return sendLocal(t("dlock.nothing"));
    // The InventoryLock hook registers each padlock.
    for (const item of items) InventoryLock(target, item, PADLOCK_ASSET_NAME as AssetLockType, Player);
    ChatRoomCharacterUpdate(target);
    sendAction(t("room.dlock", { name: nickname(Player), target: nickname(target), count: items.length }));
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
