/** Wearer-kept log shown to keyholders, to tell a legitimate removal from tampering. */
import { LIMITS } from "@/config";
import { BaseLock, KeyHolderRole } from "./roles";
import type { PadlockConfig } from "./types";

/** Legitimate ways a padlock disappears. */
export const REMOVAL_KINDS = [
    "unlocked_key",
    "unlocked_combination",
    "unlocked_timer",
    "released_invalid"
] as const;
export type RemovalKind = (typeof REMOVAL_KINDS)[number];

/** Kept when the log is full. */
export const STRICT_EVENT_KINDS = [
    "strict_enabled",
    "strict_disabled",
    "strict_permanent",
    "strict_unpermanent",
    "collar_lock_on",
    "collar_lock_off",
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
    "timer_paused",
    "remote_changed",
    "remote_undone",
    ...STRICT_EVENT_KINDS
] as const;
export type PadlockEventKind = (typeof EVENT_KINDS)[number];

export interface PadlockEvent {
    /** Trusted ms timestamp. */
    t: number
    kind: PadlockEventKind
    group?: string
    by?: number
    /** Blocked action, item name... */
    detail?: string
}

const EVENT_KIND_SET: ReadonlySet<string> = new Set(EVENT_KINDS);
const REMOVAL_KIND_SET: ReadonlySet<string> = new Set(REMOVAL_KINDS);
const DETAIL_MAX_LENGTH = 80;

export const isRemovalKind = (kind: unknown): kind is RemovalKind => typeof kind === "string" && REMOVAL_KIND_SET.has(kind);

/** Evicted last when the log is full. */
const KEPT_KINDS: ReadonlySet<string> = new Set<string>([...REMOVAL_KINDS, "locked", ...STRICT_EVENT_KINDS]);

/** Evicts routine events first so a burst cannot push an unlock out. Returns a new array. */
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

export function sanitizeEventLog(raw: unknown, max: number = LIMITS.eventLogMax): PadlockEvent[] {
    if (!Array.isArray(raw)) return [];
    return raw.slice(-max).map(sanitizeEvent).filter((e): e is PadlockEvent => e !== null);
}

export interface RemovalCheck {
    wearer: number
    me: number
    now: number
    owner?: number
    lovers: readonly number[]
    assetExists: boolean
    baseLock?: BaseLock
    config?: PadlockConfig
    placedBy?: number
    since: number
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

function couldHoldKey(event: PadlockEvent, check: RemovalCheck, config: PadlockConfig | undefined): boolean {
    const by = event.by;
    if (by === undefined) return false;
    if (by === check.me) return event.kind === "unlocked_key" ? openedByMe(event, check) : actedByMe(event, check);
    if (!config) return true;
    if (by === check.wearer) return !config.soleKey && !!config.memberNumbers?.includes(by);
    if (config.soleKey) return by === check.placedBy || by === check.owner;
    if (by === check.placedBy || config.memberNumbers?.includes(by)) return true;
    if (config.minimumRole === KeyHolderRole.OWNER) return by === check.owner;
    if (config.minimumRole === KeyHolderRole.LOVER) return by === check.owner || check.lovers.includes(by);
    // Friends, whitelist and family live in the wearer's own lists.
    return true;
}

/** A wearer who edits her own save can write any event: keep only those the padlock as last seen allows. */
export function removalIsPossible(event: PadlockEvent, check: RemovalCheck, configChanged: boolean): boolean {
    const config = configChanged ? undefined : check.config;
    switch (event.kind) {
        case "released_invalid":
            return !check.assetExists ||
                (check.baseLock === BaseLock.LOVERS && check.lovers.length === 0) ||
                (check.baseLock === BaseLock.OWNER && check.owner === undefined);
        case "unlocked_key":
            return couldHoldKey(event, check, config);
        case "unlocked_combination":
            if (event.by === check.me && !actedByMe(event, check)) return false;
            return !config || (!!config.combination && !config.soleKey);
        case "unlocked_timer": {
            if (!config) return true;
            const end = config.unlockTime ? Date.parse(config.unlockTime) : NaN;
            return Number.isFinite(end) && event.t >= end - CLOCK_MARGIN && check.now >= end - CLOCK_MARGIN;
        }
        default:
            return false;
    }
}

export function findPossibleRemoval(log: readonly PadlockEvent[], group: string, since: number, check: RemovalCheck): PadlockEvent | null {
    const configChanged = log.some((event) => event.t >= check.since - CLOCK_MARGIN &&
        ((event.kind === "config_changed" && event.group === group) || event.kind === "remote_changed") &&
        couldHoldKey(event, check, check.config));
    for (let i = log.length - 1; i >= 0; i--) {
        const event = log[i];
        if (event.t >= since && event.group === group && removalIsPossible(event, check, configChanged)) return event;
    }
    return null;
}
