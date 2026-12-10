import { t } from "@/i18n";
import { checkPadlocks } from "@/features/padlock/enforcement";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { wornState } from "@/features/padlock/worn";
import { sendLocal } from "@/sdk/messaging";

const UNDO_WINDOW_MS = 5 * 60_000;

interface PendingUndo {
    before: Item[]
    after: string
    expiresAt: number
}

let pending: PendingUndo | null = null;

const groupOf = (item: Item) => item.Asset.Group.Name;
/** Which item is in which slot: BC fills in item properties after loading, which is no change. */
const appearanceKey = () => Player.Appearance.map((item) => `${groupOf(item)}/${item.Asset.Name}`).sort().join(",");
const isLocked = (item: Item | undefined) => !!item?.Property?.LockedBy;

export function beforeRemoteChange(): Item[] {
    return wornState().appearance;
}

export function afterRemoteChange(before: Item[]): void {
    pending = { before, after: appearanceKey(), expiresAt: Date.now() + UNDO_WINDOW_MS };
}

function undoneAppearance(before: Item[], current: Item[]): Item[] {
    const free = Player.CanInteract();
    const result: Item[] = [];
    const groups = [...new Set([...current, ...before].map(groupOf))];
    for (const group of groups) {
        const was = before.find((item) => groupOf(item) === group);
        const now = current.find((item) => groupOf(item) === group);
        const keep = isLocked(was) || isLocked(now) || (!free && (was ?? now)!.Asset.Group.IsItem());
        const item = keep ? now : was;
        if (item) result.push(item);
    }
    return result;
}

export function undoRemoteChange(): void {
    const undo = pending;
    if (!undo || Date.now() > undo.expiresAt || appearanceKey() !== undo.after) {
        pending = null;
        sendLocal(t("remote.undo_expired"));
        return;
    }
    pending = null;
    Player.Appearance = undoneAppearance(undo.before, Player.Appearance);
    CharacterRefresh(Player, false);
    checkPadlocks(Player, false);
    ChatRoomCharacterUpdate(Player);
    logPadlockEvent({ kind: "remote_undone" });
    sendLocal(t("remote.undone"));
}
