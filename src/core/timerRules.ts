import type { PadlockConfig } from "./types";

export const PENALTY_CHOICES: readonly number[] = [0, 15, 30, 60, 180, 1440];

const PENALTY_MAX_MINUTES = 30 * 1440;

export function isPenaltyMinutes(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= PENALTY_MAX_MINUTES;
}

const PENALTY_INPUT = /^\s*(\d+(?:[.,]\d+)?)\s*(min|mn|m|h|hr|hrs|hours?|heures?|d|days?|j|jours?|分钟|分|小时|时|天|日)?\s*$/i;

export function parsePenaltyInput(input: string): number | null {
    const match = PENALTY_INPUT.exec(input);
    if (!match) return null;
    const amount = Number(match[1]!.replace(",", "."));
    const unit = (match[2] ?? "m").toLowerCase();
    const factor = /^(h|heure|小时|时)/.test(unit) ? 60 : /^(d|j|天|日)/.test(unit) ? 1440 : 1;
    const minutes = Math.round(amount * factor);
    return minutes >= 1 && isPenaltyMinutes(minutes) ? minutes : null;
}

export const TIMER_KEYS = ["unlockTime", "realTime"] as const;
export type TimerKey = typeof TIMER_KEYS[number];
type Timers = Pick<PadlockConfig, TimerKey | "onlineTimer" | "bothTimers">;

const TIMER_FLAGS = ["onlineTimer", "bothTimers", "hideTimer", "removeOnTimer"] as const;
export type TimerConfig = Pick<PadlockConfig, TimerKey | typeof TIMER_FLAGS[number]>;

// The second timer only counts next to an online one.
export function setTimers(config: Timers): TimerKey[] {
    return TIMER_KEYS.filter((key) => !!config[key] && (key === "unlockTime" || !!config.onlineTimer));
}

export function timerEnd(config: Timers): number | null {
    const ends = setTimers(config).map((key) => Date.parse(config[key]!));
    if (ends.length === 0) return null;
    return config.bothTimers ? Math.max(...ends) : Math.min(...ends);
}

const isDate = (value: unknown): value is string => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));

export function sanitizeTimer(raw: { [key in keyof TimerConfig]?: unknown }): TimerConfig {
    const timer: TimerConfig = {};
    for (const key of TIMER_KEYS) {
        const time = raw[key];
        if (isDate(time)) timer[key] = time;
    }
    for (const flag of TIMER_FLAGS) if (raw[flag] === true) timer[flag] = true;
    return setTimers(timer).length > 0 ? timer : {};
}

export function timerOnlyLoosens(old: TimerConfig, next: TimerConfig): boolean {
    const [oldEnd, nextEnd] = [timerEnd(old), timerEnd(next)];
    if (oldEnd === null) return true;
    if (nextEnd === null || nextEnd > oldEnd) return false;
    if ((["onlineTimer", "bothTimers", "hideTimer"] as const).some((flag) => next[flag] && !old[flag])) return false;
    return !next.onlineTimer || setTimers(old).every((key) => !!next[key] && Date.parse(next[key]) <= Date.parse(old[key]!));
}

const MINUTE = 60_000;
const iso = (time: number) => new Date(time).toISOString();

export function penalizedUnlockTime(unlockTime: string | undefined, minutes: number | undefined, now: number): string | null {
    if (!unlockTime || !minutes || minutes <= 0) return null;
    const end = new Date(unlockTime).getTime();
    if (!Number.isFinite(end) || end <= now) return null;
    return iso(end + minutes * MINUTE);
}

const OFFLINE_GRACE_MS = 2 * 60_000;

export function pauseOfflineTimers(configs: Iterable<TimerConfig>, lastSeen: number | undefined, now: number): number {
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

export function shiftedUnlockTime(unlockTime: string | undefined, deltaMs: number, now: number): string {
    const end = unlockTime ? new Date(unlockTime).getTime() : Number.NaN;
    if (!Number.isFinite(end)) return deltaMs > 0 ? iso(now + deltaMs) : "";
    return iso(Math.max(now, Math.max(end, now) + deltaMs));
}
