import { t } from "@/i18n";
import { changedGroups } from "@/core/items";
import { checkPadlocks } from "@/features/padlock/enforcement";
import { playerLocks } from "@/features/padlock/registry";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { wornState } from "@/features/padlock/worn";
import { logger } from "@/sdk/log";
import { modStorage } from "@/storage";
import { sendLocal } from "@/sdk/messaging";

const UNDO_WINDOW_MS = 5 * 60_000;

export interface RemoteChange {
    before: Item[]
    /** Slot → asset the controller left there ("" when emptied). */
    changed: Map<string, string>
    /** Slot → lock the controller left there ("" when none). */
    locksLeft: Map<string, string>
    expiresAt: number
    /** Made from the restraints menu rather than the wardrobe. */
    restraints: boolean
}

let pending: RemoteChange | null = null;

const groupOf = (item: Item) => item.Asset.Group.Name;
const lockOf = (item: Item | undefined): string => item?.Property?.LockedBy ?? "";
const isLocked = (item: Item | undefined) => lockOf(item) !== "";
const slotIn = (items: Item[], group: string) => items.find((item) => groupOf(item) === group);

export function beforeRemoteChange(): Item[] {
    return wornState().appearance;
}

/** Only the slots the controller really changed can be undone. Null when none did. */
export function afterRemoteChange(before: Item[], restraints: boolean): RemoteChange | null {
    const groups = changedGroups(ServerAppearanceBundle(before), ServerAppearanceBundle(Player.Appearance));
    // Nothing changed: the previous change stays undoable.
    if (groups.length === 0) return null;
    logger.log("Remote change:", groups);
    const changed = new Map(groups.map((group) => [group, slotIn(Player.Appearance, group)?.Asset.Name ?? ""]));
    const locksLeft = new Map(groups.map((group) => [group, lockOf(slotIn(Player.Appearance, group))]));
    pending = { before, changed, locksLeft, expiresAt: Date.now() + UNDO_WINDOW_MS, restraints };
    return pending;
}

/**
 * Changed slots go back, restraints and locks the controller added included,
 * unless changed again since, locked before the change, or now under a Divine Padlock.
 */
function undoneAppearance(undo: RemoteChange): { appearance: Item[]; reverted: number; kept: string[] } {
    const appearance = Player.Appearance.filter((item) => !undo.changed.has(groupOf(item)));
    let reverted = 0;
    const kept: string[] = [];
    for (const [group, leftThere] of undo.changed) {
        const was = slotIn(undo.before, group);
        const now = slotIn(Player.Appearance, group);
        // Locked or relocked by someone else since: theirs now.
        const relocked = lockOf(now) !== (undo.locksLeft.get(group) ?? "");
        const keep = (now?.Asset.Name ?? "") !== leftThere || relocked || isLocked(was) || !!playerLocks()[group as AssetGroupItemName];
        const item = keep ? now : was;
        if (keep) kept.push(group);
        else reverted++;
        if (item) appearance.push(item);
    }
    return { appearance, reverted, kept };
}

/** Whether undoing now would put at least one slot back. Only the latest change can be undone. */
export function canUndoRemoteChange(change: RemoteChange): boolean {
    return !modStorage.padlock.remoteUndoOff && change === pending && Date.now() <= change.expiresAt &&
        undoneAppearance(change).reverted > 0;
}

export function undoRemoteChange(change: RemoteChange): void {
    const undo = change === pending && !modStorage.padlock.remoteUndoOff ? change : null;
    if (undo) pending = null;
    const result = undo && Date.now() <= undo.expiresAt ? undoneAppearance(undo) : null;
    if (!result || result.reverted === 0) {
        logger.warn("Remote undo refused:", !undo ? "not the latest change, or turned off" : !result ? "expired" : "every changed slot changed again or is locked", undo?.changed);
        sendLocal(t("remote.undo_expired"));
        return;
    }
    if (result.kept.length > 0) logger.log("Remote undo kept:", result.kept);
    Player.Appearance = result.appearance;
    CharacterRefresh(Player, false);
    checkPadlocks(Player, false);
    ChatRoomCharacterUpdate(Player);
    logPadlockEvent({ kind: "remote_undone" });
    sendLocal(t(change.restraints ? "remote.restraints_undone" : "remote.undone"));
}
