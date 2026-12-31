import { LIMITS } from "@/config";
import type { PadlockConfig } from "./types";

const REMOVAL_KINDS = [
    "unlocked_key",
    "unlocked_combination",
    "unlocked_timer",
    "released_invalid"
] as const;
export type RemovalKind = (typeof REMOVAL_KINDS)[number];

const STRICT_EVENT_KINDS = [
    "strict_enabled",
    "strict_disabled",
    "strict_permanent",
    "strict_unpermanent",
    "collar_lock_on",
    "collar_lock_off",
    "strict_locked",
    "strict_unlocked", "safeword_undone"
] as const;

const EVENT_KINDS = [
    "locked",
    ...REMOVAL_KINDS,
    "config_changed",
    "restored",
    "bypass_blocked",
    "penalty",
    "combination_lockout",
    "clock_changed",
    "timer_paused",
    "remote_changed",
    "remote_undone",
    ...STRICT_EVENT_KINDS
] as const;
type PadlockEventKind = (typeof EVENT_KINDS)[number];

export interface PadlockEvent {
    t: number
    kind: PadlockEventKind
    group?: string
    by?: number
    detail?: string
}

const EVENT_KIND_SET: ReadonlySet<string> = new Set(EVENT_KINDS);
const REMOVAL_KIND_SET: ReadonlySet<string> = new Set(REMOVAL_KINDS);
const DETAIL_MAX_LENGTH = 80;

export const isRemovalKind = (kind: unknown): kind is RemovalKind => typeof kind === "string" && REMOVAL_KIND_SET.has(kind);

const LOGGED_KINDS = ["locked", ...REMOVAL_KINDS, "bypass_blocked", ...STRICT_EVENT_KINDS] as const;
const LOGGED_KIND_SET: ReadonlySet<string> = new Set(LOGGED_KINDS);
export type LoggedEvent = PadlockEvent & { kind: (typeof LOGGED_KINDS)[number] };

export function appendEvent(log: readonly PadlockEvent[] | undefined, event: LoggedEvent, max: number = LIMITS.eventLogMax): PadlockEvent[] {
    const next = [...(log ?? []), sanitizeEvent(event)].filter((e): e is PadlockEvent => e !== null);
    while (next.length > max) {
        const other = next.findIndex((e) => !REMOVAL_KIND_SET.has(e.kind));
        next.splice(other === -1 ? oldestReplacedRemoval(next) : other, 1);
    }
    return next;
}

function oldestReplacedRemoval(removals: readonly PadlockEvent[]): number {
    const replaced = removals.findIndex((event, i) => removals.slice(i + 1).some((later) => later.group === event.group));
    return Math.max(replaced, 0);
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

const KIND_CODES: Record<PadlockEventKind, string> = {
    locked: "l", unlocked_key: "k", unlocked_combination: "c", unlocked_timer: "t", released_invalid: "i",
    config_changed: "g", restored: "r", bypass_blocked: "b", penalty: "p", combination_lockout: "o",
    clock_changed: "h", timer_paused: "u", remote_changed: "m", remote_undone: "n",
    strict_enabled: "se", strict_disabled: "sd", strict_permanent: "sp", strict_unpermanent: "su",
    collar_lock_on: "cl", collar_lock_off: "cu", strict_locked: "sl", strict_unlocked: "sx", safeword_undone: "sw"
};
const KIND_BY_CODE = new Map(Object.entries(KIND_CODES).map(([kind, code]) => [code, kind]));
const SEPARATOR = "|";
const GROUP_PREFIX = "Item";

function packEvent(event: PadlockEvent): string {
    const fields = [
        Math.round(event.t / 1000).toString(36),
        KIND_CODES[event.kind],
        event.group?.slice(GROUP_PREFIX.length) ?? "",
        event.by?.toString(36) ?? "",
        event.detail ?? ""
    ];
    while (fields.at(-1) === "") fields.pop();
    return fields.join(SEPARATOR);
}

export const packEventLog = (log: readonly PadlockEvent[]): string[] => log.map(packEvent);

function unpackEvent(text: string): Record<string, unknown> {
    const [time = "", code = "", group, by, ...detail] = text.split(SEPARATOR);
    return {
        t: parseInt(time, 36) * 1000,
        kind: KIND_BY_CODE.get(code),
        group: group ? GROUP_PREFIX + group : undefined,
        by: by ? parseInt(by, 36) : undefined,
        detail: detail.join(SEPARATOR)
    };
}

const sanitizeEntries = (raw: readonly unknown[]): PadlockEvent[] =>
    raw.map((entry) => sanitizeEvent(typeof entry === "string" ? unpackEvent(entry) : entry)).filter((e): e is PadlockEvent => e !== null);

export const sanitizeEventLog = (raw: unknown): PadlockEvent[] => Array.isArray(raw) ? sanitizeEntries(raw.slice(-LIMITS.eventLogReceivedMax)) : [];

export const sanitizeOwnEventLog = (raw: unknown): PadlockEvent[] =>
    Array.isArray(raw) ? sanitizeEntries(raw).filter((e) => LOGGED_KIND_SET.has(e.kind)).slice(-LIMITS.eventLogMax) : [];

// A full log may have dropped its oldest events, so it proves nothing.
export function logStart(log: readonly PadlockEvent[]): number {
    if (log.length >= LIMITS.eventLogMax) return 0;
    return log[0]?.t ?? Number.MAX_SAFE_INTEGER;
}

export const erasedSince = (start: number, seenAt: number): boolean => start > seenAt + CLOCK_MARGIN;

export interface RemovalCheck {
    me: number
    owner?: number
    assetExists: boolean
    config?: PadlockConfig
    placedBy?: number
    touched?: readonly number[]
    opened?: readonly number[]
}

export const CLOCK_MARGIN = 2 * 60_000;

function actedByMe(event: PadlockEvent, check: RemovalCheck): boolean {
    return !!check.touched?.some((t) => Math.abs(t - event.t) <= CLOCK_MARGIN);
}

function openedByMe(event: PadlockEvent, check: RemovalCheck): boolean {
    return !!check.opened?.some((t) => Math.abs(t - event.t) <= CLOCK_MARGIN);
}

function couldHoldKey(event: PadlockEvent, check: RemovalCheck): boolean {
    const by = event.by;
    if (by === undefined) return false;
    if (by === check.me) return openedByMe(event, check);
    return !check.config?.soleKey || by === check.placedBy || by === check.owner;
}

function removalIsPossible(event: PadlockEvent, check: RemovalCheck): boolean {
    switch (event.kind) {
        case "released_invalid":
            return !check.assetExists;
        case "unlocked_key":
            return couldHoldKey(event, check);
        case "unlocked_combination":
            return !check.config?.soleKey && (event.by !== check.me || actedByMe(event, check));
        case "unlocked_timer":
            return true;
        default:
            return false;
    }
}

export function findPossibleRemoval(log: readonly PadlockEvent[], group: string, since: number, check: RemovalCheck): PadlockEvent | null {
    for (let i = log.length - 1; i >= 0; i--) {
        const event = log[i];
        if (event.t >= since && event.group === group && removalIsPossible(event, check)) return event;
    }
    return null;
}
