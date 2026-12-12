/** Kept in OnlineSharedSettings (BC shares unknown keys), so it shows even when the wearer's mod is off. */
import { STRICT_MARK_KEY as MARK_KEY } from "@/config";
import { modStorage } from "@/storage";

const MARK_VALUE = "permanent";

export function hasPermanentStrictMark(character: Character | null | undefined): boolean {
    const shared = character?.OnlineSharedSettings as Record<string, unknown> | undefined;
    return shared?.[MARK_KEY] === MARK_VALUE;
}

export function markPermanentStrict(): void {
    if (modStorage.padlock.strictPermanent !== true || !Player.OnlineSharedSettings) return;
    if (hasPermanentStrictMark(Player)) return;
    (Player.OnlineSharedSettings as unknown as Record<string, unknown>)[MARK_KEY] = MARK_VALUE;
    ServerAccountUpdate.QueueData({ OnlineSharedSettings: Player.OnlineSharedSettings });
}

/** Only when a full-collar owner lifts it. */
export function unmarkPermanentStrict(): void {
    if (!hasPermanentStrictMark(Player)) return;
    delete (Player.OnlineSharedSettings as unknown as Record<string, unknown>)[MARK_KEY];
    ServerAccountUpdate.QueueData({ OnlineSharedSettings: Player.OnlineSharedSettings });
}
