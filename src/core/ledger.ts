/**
 * Keyholder ledger: every keyholder remembers, in their own storage, which padlocks they hold
 * the key to. When the wearer shows up again, the ledger tells which padlocks vanished, so the
 * keyholder can check the wearer's event log and be alerted about unexplained removals.
 *
 * The wearer cannot edit this data: it lives on the keyholder's computer.
 */
import { LIMITS } from "../config";
import { isBaseLock, type BaseLock } from "./roles";
import { sanitizePublicConfig } from "./snapshot";
import type { PadlockConfig } from "./types";

type Group = AssetGroupItemName;

/** How the padlocked item looked, so a keyholder can put it back if it vanishes. */
export interface LedgerItemLook {
    color?: string | string[]
    craft?: Record<string, unknown>
    property?: Record<string, unknown>
}

export interface LedgerPadlock {
    /** Asset name of the padlocked item. */
    item: string
    baseLock?: BaseLock
    /** Last trusted time the padlock was seen on the wearer. */
    seenAt: number
    look?: LedgerItemLook
    /** The padlock's public settings (never the combination, which stays with the wearer). */
    config?: PadlockConfig
    /** Member number of whoever put the padlock on. */
    placedBy?: number
}

export interface LedgerWearer {
    name: string
    seenAt: number
    padlocks: Partial<Record<Group, LedgerPadlock>>
}

/** Keyed by the wearer's member number. */
export type LedgerState = Record<string, LedgerWearer>;

export interface ObservedPadlock {
    group: Group
    item: string
    baseLock?: BaseLock
    look?: LedgerItemLook
    config?: PadlockConfig
    placedBy?: number
}

export interface LedgerUpdate {
    state: LedgerState
    /** Padlocks the ledger knew about that are no longer on the wearer. */
    missing: { group: Group; padlock: LedgerPadlock }[]
}

const isGroupName = (v: unknown): v is Group => typeof v === "string" && /^Item\w{1,40}$/.test(v);
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isMember = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/**
 * `seenAt` is only moved forward once it is this old: every snapshot received from the wearer
 * would otherwise change the ledger, and each change is a save to the server.
 */
export const SEEN_REFRESH_MS = 15 * 60_000;
/** Wearers not seen for this long are forgotten. */
export const LEDGER_EXPIRY_MS = 90 * 24 * 60 * 60_000;

const refreshedSeenAt = (previous: number | undefined, now: number): number =>
    previous !== undefined && previous <= now && now - previous < SEEN_REFRESH_MS ? previous : now;

/**
 * Records what the wearer currently wears.
 * @param present - Every group still padlocked on the wearer (keyed or not): a padlock whose
 *   key we lost is not "missing", it just stops being tracked.
 * @param keyed - Padlocks we hold the key to, tracked from now on.
 */
export function observeWearer(
    state: LedgerState,
    memberNumber: number,
    name: string,
    present: readonly Group[],
    keyed: readonly ObservedPadlock[],
    now: number,
    max: number = LIMITS.ledgerWearersMax
): LedgerUpdate {
    const key = String(memberNumber);
    const previous = state[key];
    const presentSet = new Set(present);
    const missing: LedgerUpdate["missing"] = [];
    for (const [group, padlock] of Object.entries(previous?.padlocks ?? {}) as [Group, LedgerPadlock][]) {
        if (!presentSet.has(group)) missing.push({ group, padlock });
    }

    const next: LedgerState = { ...state };
    if (keyed.length === 0) {
        delete next[key];
    } else {
        const padlocks: LedgerWearer["padlocks"] = {};
        for (const p of keyed) {
            const seenAt = refreshedSeenAt(previous?.padlocks[p.group]?.seenAt, now);
            const padlock: LedgerPadlock = { item: p.item, baseLock: p.baseLock, seenAt };
            const look = sanitizeLook(p.look);
            if (look) padlock.look = look;
            if (p.config) padlock.config = sanitizePublicConfig(p.config as Record<string, unknown>);
            if (isMember(p.placedBy)) padlock.placedBy = p.placedBy;
            padlocks[p.group] = padlock;
        }
        next[key] = { name: name.slice(0, 60), seenAt: refreshedSeenAt(previous?.seenAt, now), padlocks };
    }
    return { state: pruneLedger(next, max, now), missing };
}

/** Bounds what one item look may take in the keyholder's storage. */
const LOOK_MAX_LENGTH = 6000;
const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Validates an item look; `undefined` when absent, malformed or too big. */
export function sanitizeLook(raw: unknown): LedgerItemLook | undefined {
    if (!isPlainObject(raw)) return undefined;
    const look: LedgerItemLook = {};
    if (typeof raw.color === "string") look.color = raw.color.slice(0, 40);
    else if (Array.isArray(raw.color) && raw.color.every((c) => typeof c === "string")) look.color = raw.color.slice(0, 40).map((c) => c.slice(0, 40));
    if (isPlainObject(raw.craft)) look.craft = raw.craft;
    if (isPlainObject(raw.property)) look.property = raw.property;
    if (Object.keys(look).length === 0) return undefined;
    try {
        const json = JSON.stringify(look);
        return json.length <= LOOK_MAX_LENGTH ? (JSON.parse(json) as LedgerItemLook) : undefined;
    } catch {
        return undefined;
    }
}

/** Removes the given padlocks from the ledger (once their disappearance has been handled). */
export function forgetPadlocks(state: LedgerState, memberNumber: number, groups: readonly Group[]): LedgerState {
    const key = String(memberNumber);
    const wearer = state[key];
    if (!wearer) return state;
    const padlocks = { ...wearer.padlocks };
    for (const group of groups) delete padlocks[group];
    const next = { ...state };
    if (Object.keys(padlocks).length === 0) delete next[key];
    else next[key] = { ...wearer, padlocks };
    return next;
}

/** Keeps the `max` most recently seen wearers, and with `now`, only those seen in the last 90 days. */
export function pruneLedger(state: LedgerState, max: number = LIMITS.ledgerWearersMax, now?: number): LedgerState {
    if (now !== undefined && Object.values(state).some((w) => now - w.seenAt > LEDGER_EXPIRY_MS)) {
        state = Object.fromEntries(Object.entries(state).filter(([, w]) => now - w.seenAt <= LEDGER_EXPIRY_MS));
    }
    const keys = Object.keys(state);
    if (keys.length <= max) return state;
    const keep = keys.sort((a, b) => state[b].seenAt - state[a].seenAt).slice(0, max);
    return Object.fromEntries(keep.map((k) => [k, state[k]]));
}

/** Validates a ledger read from storage. */
export function sanitizeLedger(raw: unknown, max: number = LIMITS.ledgerWearersMax): LedgerState {
    const state: LedgerState = {};
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return state;
    for (const [key, value] of Object.entries(raw)) {
        if (!/^\d{1,12}$/.test(key) || typeof value !== "object" || value === null) continue;
        const wearer = value as Record<string, unknown>;
        if (!isTime(wearer.seenAt) || typeof wearer.padlocks !== "object" || wearer.padlocks === null) continue;
        const padlocks: LedgerWearer["padlocks"] = {};
        for (const [group, entry] of Object.entries(wearer.padlocks as Record<string, unknown>)) {
            if (!isGroupName(group) || typeof entry !== "object" || entry === null) continue;
            const p = entry as Record<string, unknown>;
            if (typeof p.item !== "string" || !isTime(p.seenAt)) continue;
            const padlock: LedgerPadlock = { item: p.item.slice(0, 60), seenAt: p.seenAt, baseLock: isBaseLock(p.baseLock) ? p.baseLock : undefined };
            const look = sanitizeLook(p.look);
            if (look) padlock.look = look;
            if (isPlainObject(p.config)) padlock.config = sanitizePublicConfig(p.config);
            if (isMember(p.placedBy)) padlock.placedBy = p.placedBy;
            padlocks[group] = padlock;
        }
        if (Object.keys(padlocks).length === 0) continue;
        state[key] = { name: typeof wearer.name === "string" ? wearer.name.slice(0, 60) : "", seenAt: wearer.seenAt, padlocks };
    }
    return pruneLedger(state, max);
}
