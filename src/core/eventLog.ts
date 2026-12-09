/**
 * Padlock event log kept by the wearer and shown to keyholders.
 *
 * It records how padlocks were put, changed and removed, and every blocked cheat attempt, so
 * keyholders can tell a legitimate removal (key, combination, timer...) from tampering.
 * Pure data helpers: the feature module decides when to log.
 */
import { LIMITS } from "../config";

/** Ways a padlock can legitimately disappear. */
export const REMOVAL_KINDS = [
    "unlocked_key",
    "unlocked_combination",
    "unlocked_timer",
    "unlocked_rescue",
    "released_invalid"
] as const;
export type RemovalKind = (typeof REMOVAL_KINDS)[number];

/** Strict mode changes (kept when the log is full, so keyholders can follow them). */
export const STRICT_EVENT_KINDS = [
    "strict_enabled",
    "strict_disabled",
    "strict_permanent",
    "strict_locked",
    "strict_unlocked", "safeword_undone"
] as const;

export const EVENT_KINDS = [
    "locked",
    ...REMOVAL_KINDS,
    "config_changed",
    "restored",
    "bypass_blocked",
    "penalty",
    "combination_lockout",
    "clock_changed",
    ...STRICT_EVENT_KINDS
] as const;
export type PadlockEventKind = (typeof EVENT_KINDS)[number];

export interface PadlockEvent {
    /** Trusted time (ms since epoch). */
    t: number
    kind: PadlockEventKind
    group?: string
    /** Member number of whoever caused the event, when known. */
    by?: number
    /** Short free text (blocked action, item name...). */
    detail?: string
}

const EVENT_KIND_SET: ReadonlySet<string> = new Set(EVENT_KINDS);
const REMOVAL_KIND_SET: ReadonlySet<string> = new Set(REMOVAL_KINDS);
const DETAIL_MAX_LENGTH = 80;

export const isRemovalKind = (kind: unknown): kind is RemovalKind => typeof kind === "string" && REMOVAL_KIND_SET.has(kind);

/** Events keyholders need to explain a removal; evicted last when the log is full. */
const KEPT_KINDS: ReadonlySet<string> = new Set<string>([...REMOVAL_KINDS, "locked", ...STRICT_EVENT_KINDS]);

/**
 * Appends an event and keeps at most `max`. When full, the oldest routine event (restore,
 * blocked cheat...) goes first, so a burst of them cannot push an unlock out of the log.
 * Returns a new array.
 */
export function appendEvent(log: readonly PadlockEvent[] | undefined, event: PadlockEvent, max: number = LIMITS.eventLogMax): PadlockEvent[] {
    const next = [...(log ?? []), sanitizeEvent(event)].filter((e): e is PadlockEvent => e !== null);
    while (next.length > max) {
        const routine = next.findIndex((e) => !KEPT_KINDS.has(e.kind));
        next.splice(routine === -1 ? 0 : routine, 1);
    }
    return next;
}

function sanitizeEvent(raw: unknown): PadlockEvent | null {
    if (typeof raw !== "object" || raw === null) return null;
    const e = raw as Record<string, unknown>;
    if (typeof e.t !== "number" || !Number.isFinite(e.t) || typeof e.kind !== "string" || !EVENT_KIND_SET.has(e.kind)) return null;
    const event: PadlockEvent = { t: e.t, kind: e.kind as PadlockEventKind };
    if (typeof e.group === "string" && /^Item\w{1,40}$/.test(e.group)) event.group = e.group;
    if (typeof e.by === "number" && Number.isSafeInteger(e.by) && e.by >= 0) event.by = e.by;
    if (typeof e.detail === "string" && e.detail !== "") event.detail = e.detail.slice(0, DETAIL_MAX_LENGTH);
    return event;
}

/** Validates a log read from storage or received from another player. */
export function sanitizeEventLog(raw: unknown, max: number = LIMITS.eventLogMax): PadlockEvent[] {
    if (!Array.isArray(raw)) return [];
    return raw.slice(-max).map(sanitizeEvent).filter((e): e is PadlockEvent => e !== null);
}

/**
 * The event explaining why the padlock on `group` disappeared after `since`, or `null` when
 * the log has no legitimate reason for it.
 */
export function findRemovalEvent(log: readonly PadlockEvent[], group: string, since: number): PadlockEvent | null {
    for (let i = log.length - 1; i >= 0; i--) {
        const event = log[i];
        if (event.t < since) break;
        if (event.group === group && isRemovalKind(event.kind)) return event;
    }
    return null;
}
