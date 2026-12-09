/**
 * Pure rules for the padlock timer (keyholder adjustments, cheat penalties) and for what strict mode
 * lets the wearer change on their account (item permission, black and ghost lists).
 */

/** Penalty choices, in minutes added to the timer per cheat attempt (0: off). */
export const PENALTY_CHOICES: readonly number[] = [0, 15, 30, 60, 180, 1440];

export function isPenaltyMinutes(value: unknown): value is number {
    return typeof value === "number" && PENALTY_CHOICES.includes(value);
}

const MINUTE = 60_000;
const iso = (time: number) => new Date(time).toISOString();

/**
 * The timer after a cheat penalty, or null when nothing changes: no penalty, no timer (a penalty
 * never creates one: that would give the padlock an opening date) or a timer that already ran out.
 */
export function penalizedUnlockTime(unlockTime: string | undefined, minutes: number | undefined, now: number): string | null {
    if (!unlockTime || !minutes || minutes <= 0) return null;
    const end = new Date(unlockTime).getTime();
    if (!Number.isFinite(end) || end <= now) return null;
    return iso(end + minutes * MINUTE);
}

/**
 * The timer after a keyholder adds (`deltaMs` > 0) or removes time. Without a timer, adding starts
 * one from now and removing keeps none; a timer that ran out restarts from now; removing never goes
 * before now (the padlock then opens at once).
 */
export function shiftedUnlockTime(unlockTime: string | undefined, deltaMs: number, now: number): string {
    const end = unlockTime ? new Date(unlockTime).getTime() : Number.NaN;
    if (!Number.isFinite(end)) return deltaMs > 0 ? iso(now + deltaMs) : "";
    return iso(Math.max(now, Math.max(end, now) + deltaMs));
}

/**
 * Strict mode: the item permission may only open up. Returns the level to keep and whether the
 * requested one was refused. Higher levels are more restrictive (BC's AllowedInteractions).
 */
export function clampPermission(requested: number, floor: number, strict: boolean): { level: number; refused: boolean } {
    if (strict && requested > floor) return { level: floor, refused: true };
    return { level: requested, refused: false };
}

/**
 * Strict mode: protected members newly put on a black or ghost list are taken off again; members
 * already on it stay (they were there before).
 */
export function stripProtectedAdditions(
    next: readonly number[],
    known: readonly number[],
    protectedMembers: ReadonlySet<number>
): { list: number[]; removed: number[] } {
    const before = new Set(known);
    const removed = next.filter((member) => !before.has(member) && protectedMembers.has(member));
    if (removed.length === 0) return { list: [...next], removed };
    return { list: next.filter((member) => !removed.includes(member)), removed };
}
