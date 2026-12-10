import { t } from "@/i18n";
import { checkPadlocks } from "@/features/padlock/enforcement";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { wornState } from "@/features/padlock/worn";
import { logger } from "@/sdk/log";
import { sendLocal } from "@/sdk/messaging";

const UNDO_WINDOW_MS = 5 * 60_000;

interface PendingUndo {
    before: Item[]
    /** Slot → asset the controller left there ("" when emptied). */
    changed: Map<string, string>
    expiresAt: number
}

let pending: PendingUndo | null = null;

const groupOf = (item: Item) => item.Asset.Group.Name;
const isLocked = (item: Item | undefined) => !!item?.Property?.LockedBy;
const slotIn = (items: Item[], group: string) => items.find((item) => groupOf(item) === group);
const slotKey = (item: Item | undefined) => (item ? JSON.stringify([item.Asset.Name, item.Color, item.Property, item.Craft]) : "");

export function beforeRemoteChange(): Item[] {
    return wornState().appearance;
}

/** Only the slots the controller changed can be undone. Returns whether any changed. */
export function afterRemoteChange(before: Item[]): boolean {
    const changed = new Map<string, string>();
    for (const group of new Set([...before, ...Player.Appearance].map(groupOf))) {
        const now = slotIn(Player.Appearance, group);
        if (slotKey(slotIn(before, group)) !== slotKey(now)) changed.set(group, now?.Asset.Name ?? "");
    }
    // Nothing changed: the previous change stays undoable.
    if (changed.size === 0) return false;
    pending = { before, changed, expiresAt: Date.now() + UNDO_WINDOW_MS };
    return true;
}

/** Changed slots go back, unless changed again since, locked, or out of reach. */
function undoneAppearance(undo: PendingUndo): { appearance: Item[]; reverted: number } {
    const free = Player.CanInteract();
    const appearance = Player.Appearance.filter((item) => !undo.changed.has(groupOf(item)));
    let reverted = 0;
    for (const [group, leftThere] of undo.changed) {
        const was = slotIn(undo.before, group);
        const now = slotIn(Player.Appearance, group);
        const keep = (now?.Asset.Name ?? "") !== leftThere || isLocked(was) || isLocked(now) ||
            (!free && (was ?? now)!.Asset.Group.IsItem());
        const item = keep ? now : was;
        if (!keep) reverted++;
        if (item) appearance.push(item);
    }
    return { appearance, reverted };
}

/** Whether undoing now would put at least one slot back. */
export function canUndoRemoteChange(): boolean {
    return !!pending && Date.now() <= pending.expiresAt && undoneAppearance(pending).reverted > 0;
}

export function undoRemoteChange(): void {
    const undo = pending;
    pending = null;
    const result = undo && Date.now() <= undo.expiresAt ? undoneAppearance(undo) : null;
    if (!result || result.reverted === 0) {
        logger.warn("Remote undo refused:", !undo ? "nothing to undo" : !result ? "expired" : "every changed slot changed again or is locked", undo?.changed);
        sendLocal(t("remote.undo_expired"));
        return;
    }
    Player.Appearance = result.appearance;
    CharacterRefresh(Player, false);
    checkPadlocks(Player, false);
    ChatRoomCharacterUpdate(Player);
    logPadlockEvent({ kind: "remote_undone" });
    sendLocal(t("remote.undone"));
}
