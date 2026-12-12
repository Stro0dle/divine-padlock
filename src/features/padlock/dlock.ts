/** /dlock: Divine Padlock on every free lockable item. */
import { PADLOCK_ASSET_NAME } from "@/config";
import { t } from "@/i18n";
import { findRoomCharacter, nickname } from "@/sdk/characters";
import { sendAction, sendLocal } from "@/sdk/messaging";
import { canPutPadlockOn } from "./registry";
import { batchLock } from "./guards";
import { sendPutPadlocks } from "./network";
import { groupOf } from "./marker";
import { saveStorage } from "@/storage";

/** Every lockable item without a lock, even under other layers. */
function freeLockableItems(target: Character): Item[] {
    return target.Appearance.filter((item) =>
        item.Asset.Group.Category === "Item" && item.Asset.AllowLock && !item.Property?.LockedBy);
}

function lockAll(query: string): void {
    const target = findRoomCharacter(query);
    if (!target) return sendLocal(t("dlock.not_found"));
    // Locking yourself while bound only makes it stricter.
    const allowed = target.IsPlayer() || (target.AllowItem && Player.CanInteract());
    if (!allowed || !canPutPadlockOn(Player, target)) return sendLocal(t("dlock.not_allowed"));

    const items = freeLockableItems(target);
    if (items.length === 0) return sendLocal(t("dlock.nothing"));
    batchLock.run(() => {
        for (const item of items) InventoryLock(target, item, PADLOCK_ASSET_NAME as AssetLockType, Player);
    });
    if (target.IsPlayer()) saveStorage();
    // BC drops the marker on items the sender could not add: the packet still registers them.
    else if (target.UltimatePadlock) sendPutPadlocks(target, items.map(groupOf));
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
