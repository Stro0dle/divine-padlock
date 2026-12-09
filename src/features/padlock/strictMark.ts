/**
 * Public mark of permanent strict mode, kept by the BC server in OnlineSharedSettings (BC keeps
 * unknown keys there and sends them to everyone in the room). It stays visible when the wearer's mod
 * is not running, so the other players' mods can tell that it should be.
 */
import { modStorage } from "@/storage";

const MARK_KEY = "UltimatePadlockStrict";
const MARK_VALUE = "permanent";

/** Whether `character` is marked as being in permanent strict mode. */
export function hasPermanentStrictMark(character: Character | null | undefined): boolean {
    const shared = character?.OnlineSharedSettings as Record<string, unknown> | undefined;
    return shared?.[MARK_KEY] === MARK_VALUE;
}

/** Puts the mark on the player's account once strict mode is permanent. Never removes it. */
export function markPermanentStrict(): void {
    if (modStorage.padlock.strictPermanent !== true || !Player.OnlineSharedSettings) return;
    if (hasPermanentStrictMark(Player)) return;
    (Player.OnlineSharedSettings as unknown as Record<string, unknown>)[MARK_KEY] = MARK_VALUE;
    ServerAccountUpdate.QueueData({ OnlineSharedSettings: Player.OnlineSharedSettings });
}
