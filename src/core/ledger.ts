/**
 * Keyholder ledger: every keyholder remembers, in their own storage, which padlocks they hold
 * the key to. When the wearer shows up again, the ledger tells which padlocks vanished, so the
 * keyholder can check the wearer's event log and be alerted about unexplained removals.
 *
 * The wearer cannot edit this data: it lives on the keyholder's computer.
 */
import { LIMITS } from "../config";
import { isBaseLock, type BaseLock } from "./roles";

type Group = AssetGroupItemName;

export interface LedgerPadlock {
    /** Asset name of the padlocked item. */
    item: string
    baseLock?: BaseLock
    /** Last trusted time the padlock was seen on the wearer. */
    seenAt: number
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
}

export interface LedgerUpdate {
    state: LedgerState
    /** Padlocks the ledger knew about that are no longer on the wearer. */
    missing: { group: Group; padlock: LedgerPadlock }[]
}

const isGroupName = (v: unknown): v is Group => typeof v === "string" && /^Item\w{1,40}$/.test(v);
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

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
        for (const p of keyed) padlocks[p.group] = { item: p.item, baseLock: p.baseLock, seenAt: now };
        next[key] = { name: name.slice(0, 60), seenAt: now, padlocks };
    }
    return { state: pruneLedger(next, max), missing };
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

/** Keeps the `max` most recently seen wearers. */
export function pruneLedger(state: LedgerState, max: number = LIMITS.ledgerWearersMax): LedgerState {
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
            padlocks[group] = { item: p.item.slice(0, 60), seenAt: p.seenAt, baseLock: isBaseLock(p.baseLock) ? p.baseLock : undefined };
        }
        if (Object.keys(padlocks).length === 0) continue;
        state[key] = { name: typeof wearer.name === "string" ? wearer.name.slice(0, 60) : "", seenAt: wearer.seenAt, padlocks };
    }
    return pruneLedger(state, max);
}
