import type { PadlockConfig } from "./types";

/** Presets in minutes (0: off); any whole number up to the max is allowed. */
export const PENALTY_CHOICES: readonly number[] = [0, 15, 30, 60, 180, 1440];

export const PENALTY_MAX_MINUTES = 30 * 1440;

export function isPenaltyMinutes(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= PENALTY_MAX_MINUTES;
}

const PENALTY_INPUT = /^\s*(\d+(?:[.,]\d+)?)\s*(min|mn|m|h|hr|hrs|hours?|heures?|d|days?|j|jours?|分钟|分|小时|时|天|日)?\s*$/i;

/** "45", "2h", "1.5 h", "3d", "2 jours", "3天" → minutes, or null. */
export function parsePenaltyInput(input: string): number | null {
    const match = PENALTY_INPUT.exec(input);
    if (!match) return null;
    const amount = Number(match[1]!.replace(",", "."));
    const unit = (match[2] ?? "m").toLowerCase();
    const factor = /^(h|heure|小时|时)/.test(unit) ? 60 : /^(d|j|天|日)/.test(unit) ? 1440 : 1;
    const minutes = Math.round(amount * factor);
    return minutes >= 1 && isPenaltyMinutes(minutes) ? minutes : null;
}

const MINUTE = 60_000;
const iso = (time: number) => new Date(time).toISOString();

/** Null when unchanged. Never creates a timer: that would give the padlock an opening date. */
export function penalizedUnlockTime(unlockTime: string | undefined, minutes: number | undefined, now: number): string | null {
    if (!unlockTime || !minutes || minutes <= 0) return null;
    const end = new Date(unlockTime).getTime();
    if (!Number.isFinite(end) || end <= now) return null;
    return iso(end + minutes * MINUTE);
}

export const OFFLINE_GRACE_MS = 2 * 60_000;

export function pauseOfflineTimers(configs: Iterable<PadlockConfig>, lastSeen: number | undefined, now: number): number {
    if (lastSeen === undefined || now - lastSeen <= OFFLINE_GRACE_MS) return 0;
    const gap = now - lastSeen;
    let shifted = false;
    for (const config of configs) {
        if (!config.onlineTimer || !config.unlockTime) continue;
        const end = new Date(config.unlockTime).getTime();
        if (!Number.isFinite(end) || end <= lastSeen) continue;
        config.unlockTime = iso(end + gap);
        shifted = true;
    }
    return shifted ? gap : 0;
}

/** No/expired timer restarts from now; never goes before now. `""` = no timer. */
export function shiftedUnlockTime(unlockTime: string | undefined, deltaMs: number, now: number): string {
    const end = unlockTime ? new Date(unlockTime).getTime() : Number.NaN;
    if (!Number.isFinite(end)) return deltaMs > 0 ? iso(now + deltaMs) : "";
    return iso(Math.max(now, Math.max(end, now) + deltaMs));
}

/** On a padlock they put on themselves, the wearer can't make the timer end now or earlier. */
export function selfTimerAllowed(unlockTime: string, now: number | null): boolean {
    if (unlockTime === "") return true;
    const end = new Date(unlockTime).getTime();
    return now !== null && Number.isFinite(end) && end > now;
}
