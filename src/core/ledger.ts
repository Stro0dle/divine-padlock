import { LIMITS } from "@/config";
import { isBaseLock, KEY_HOLDER_ROLES, type BaseLock } from "./roles";
import { sanitizePublicConfig } from "./snapshot";
import type { PadlockConfig } from "./types";
import { isGroupName, isMember } from "./guards";

type Group = AssetGroupItemName;

export interface LedgerItemLook {
    color?: string | string[]
    craft?: Record<string, unknown>
    property?: Record<string, unknown>
}

export interface LedgerPadlock {
    item: string
    baseLock?: BaseLock
    seenAt: number
    look?: LedgerItemLook
    config?: PadlockConfig
    placedBy?: number
}

export interface LedgerStrict {
    forever?: boolean
    lockedBy?: number
}

export interface LedgerWearer {
    name: string
    seenAt: number
    padlocks: Partial<Record<Group, LedgerPadlock>>
    lost?: Partial<Record<Group, LedgerPadlock>>
    touched?: number[]
    opened?: LedgerOpened
    rebaseUntil?: number
    strict?: LedgerStrict
}

type LedgerOpened = Partial<Record<Group, number[]>>;

interface ObserveOptions {
    max?: number
    strict?: LedgerStrict
    me?: number
}

export type LedgerState = Record<string, LedgerWearer>;

interface ObservedPadlock {
    group: Group
    item: string
    baseLock?: BaseLock
    look?: LedgerItemLook
    config?: PadlockConfig
    placedBy?: number
}

export interface LedgerUpdate {
    state: LedgerState
    missing: { group: Group; padlock: LedgerPadlock }[]
    touched: number[]
    opened: LedgerOpened
}

const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export const SEEN_REFRESH_MS = 15 * 60_000;
export const LEDGER_EXPIRY_MS = 90 * 24 * 60 * 60_000;

const refreshedSeenAt = (previous: number | undefined, now: number): number =>
    previous !== undefined && previous <= now && now - previous < SEEN_REFRESH_MS ? previous : now;

const rank = (role: unknown): number => KEY_HOLDER_ROLES.indexOf(role as never);

const laterTime = (a: string, b: string): string => (Date.parse(a) > Date.parse(b) ? a : b);

function tightenTimers(config: PadlockConfig, old: PadlockConfig, next: PadlockConfig): void {
    if (old.onlineTimer && old.bothTimers) config.onlineTimer = config.bothTimers = true;
    const needed = config.bothTimers ? old.realTime ?? next.realTime : undefined;
    const realTime = old.realTime && next.realTime ? laterTime(old.realTime, next.realTime) : needed;
    const unlockTime = old.unlockTime && next.unlockTime ? laterTime(old.unlockTime, next.unlockTime) : undefined;
    delete config.unlockTime;
    delete config.realTime;
    if (!unlockTime) return;
    config.unlockTime = unlockTime;
    if (realTime) config.realTime = realTime;
}

export function tighterConfig(old: PadlockConfig, next: PadlockConfig): PadlockConfig {
    const config: PadlockConfig = { ...next };
    if (old.soleKey) config.soleKey = true;
    const members = (next.memberNumbers ?? []).filter((member) => old.memberNumbers?.includes(member));
    if (members.length > 0) config.memberNumbers = members;
    else delete config.memberNumbers;
    if (!old.combination) delete config.combination;
    tightenTimers(config, old, next);
    if (rank(old.minimumRole) > rank(next.minimumRole)) config.minimumRole = old.minimumRole;
    return config;
}

const samePadlock = (known: LedgerPadlock, seen: ObservedPadlock): boolean =>
    known.item === seen.item && (known.placedBy === undefined || known.placedBy === seen.placedBy);

interface Guard {
    rebased: boolean
    me?: number
}

function ledgerPadlock(p: ObservedPadlock, known: LedgerPadlock | undefined, now: number, guard: Guard): LedgerPadlock {
    const kept = known && samePadlock(known, p) ? known : undefined;
    const guarded = !!kept && !guard.rebased && guard.me !== undefined && kept.placedBy === guard.me;
    const padlock: LedgerPadlock = {
        item: p.item,
        baseLock: guarded ? kept.baseLock : p.baseLock,
        seenAt: refreshedSeenAt(kept?.seenAt, now)
    };
    const look = sanitizeLook(p.look);
    if (look) padlock.look = look;
    if (p.config) {
        const config = sanitizePublicConfig(p.config as Record<string, unknown>);
        padlock.config = guarded && kept.config ? tighterConfig(kept.config, config) : config;
    }
    if (isMember(p.placedBy)) padlock.placedBy = p.placedBy;
    return padlock;
}

function unspentOpened(opened: LedgerOpened, padlocks: LedgerWearer["padlocks"], now: number): LedgerOpened {
    const unspent: LedgerOpened = {};
    for (const [group, times] of Object.entries(opened) as [Group, number[]][]) {
        const kept = padlocks[group] ? times.filter((t) => now - t <= OPENED_SETTLE) : times;
        if (kept.length > 0) unspent[group] = kept;
    }
    return unspent;
}

export function observeWearer(
    state: LedgerState,
    memberNumber: number,
    name: string,
    present: readonly Group[],
    keyed: readonly ObservedPadlock[],
    now: number,
    { max = LIMITS.ledgerWearersMax, strict, me }: ObserveOptions = {}
): LedgerUpdate {
    const key = String(memberNumber);
    const previous = state[key];
    const presentSet = new Set(present);
    const seen = new Map(keyed.map((p) => [p.group, p]));
    const missing: LedgerUpdate["missing"] = [];
    for (const [group, padlock] of Object.entries(previous?.padlocks ?? {}) as [Group, LedgerPadlock][]) {
        const current = seen.get(group);
        if (!presentSet.has(group) || !current || !samePadlock(padlock, current)) missing.push({ group, padlock });
    }

    const touched = previous?.touched ?? [];
    const opened = previous?.opened ?? {};
    const lost: LedgerWearer["lost"] = { ...previous?.lost };
    for (const group of Object.keys(lost) as Group[]) {
        const back = seen.get(group);
        if (presentSet.has(group) && back && samePadlock(lost[group]!, back)) delete lost[group];
    }
    const hasLost = Object.keys(lost).length > 0;
    const next: LedgerState = { ...state };
    if (keyed.length === 0 && !strict && !hasLost) {
        delete next[key];
    } else {
        const rebased = (previous?.rebaseUntil ?? 0) >= now;
        const padlocks: LedgerWearer["padlocks"] = {};
        for (const p of keyed) padlocks[p.group] = ledgerPadlock(p, previous?.padlocks[p.group], now, { rebased, me });
        const wearer: LedgerWearer = { name: name.slice(0, 60), seenAt: refreshedSeenAt(previous?.seenAt, now), padlocks };
        if (touched.length > 0) wearer.touched = touched;
        if (hasLost) wearer.lost = lost;
        const unspent = unspentOpened(opened, padlocks, now);
        if (Object.keys(unspent).length > 0) wearer.opened = unspent;
        if (rebased) wearer.rebaseUntil = previous!.rebaseUntil;
        if (strict) wearer.strict = strict;
        next[key] = wearer;
    }
    return { state: pruneLedger(next, max, now), missing, touched, opened };
}

const OPENED_SETTLE = 5 * 60_000;
const OPENED_MAX = 4;

export function openWearer(state: LedgerState, memberNumber: number, groups: readonly Group[], now: number): LedgerState {
    const wearer = state[String(memberNumber)];
    const fresh = groups.filter((group) => {
        const last = wearer?.opened?.[group]?.at(-1);
        return last === undefined || now - last >= TOUCH_THROTTLE;
    });
    if (!wearer || fresh.length === 0) return state;
    const opened = { ...wearer.opened };
    for (const group of fresh) opened[group] = [...(opened[group] ?? []), now].slice(-OPENED_MAX);
    return { ...state, [String(memberNumber)]: { ...wearer, opened } };
}

const TOUCHED_MAX = 10;
const TOUCH_THROTTLE = 60_000;
const REBASE_WINDOW = 60_000;

export function touchWearer(state: LedgerState, memberNumber: number, now: number, rebase = false): LedgerState {
    const wearer = state[String(memberNumber)];
    if (!wearer) return state;
    const last = wearer.touched?.[wearer.touched.length - 1];
    const fresh = last === undefined || now - last >= TOUCH_THROTTLE;
    if (!fresh && !rebase) return state;
    const next: LedgerWearer = { ...wearer };
    if (fresh) next.touched = [...(wearer.touched ?? []), now].slice(-TOUCHED_MAX);
    if (rebase) next.rebaseUntil = now + REBASE_WINDOW;
    return { ...state, [String(memberNumber)]: next };
}

const LOOK_MAX_LENGTH = 6000;
const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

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

export function dropLost(state: LedgerState, memberNumber: number, groups: readonly Group[]): LedgerState {
    const key = String(memberNumber);
    const { lost, ...wearer } = state[key] ?? {};
    if (!lost || !groups.some((group) => lost[group])) return state;
    const kept = Object.fromEntries(Object.entries(lost).filter(([group]) => !groups.includes(group as Group)));
    const next = { ...state };
    if (Object.keys(kept).length > 0) next[key] = { ...state[key], lost: kept };
    else if (Object.keys(state[key].padlocks).length > 0 || state[key].strict) next[key] = wearer as LedgerWearer;
    else delete next[key];
    return next;
}

export function markLost(state: LedgerState, memberNumber: number, name: string, lost: readonly { group: Group; padlock: LedgerPadlock }[], now: number): LedgerState {
    if (lost.length === 0) return state;
    const key = String(memberNumber);
    const wearer: LedgerWearer = state[key] ? { ...state[key] } : { name: name.slice(0, 60), seenAt: now, padlocks: {} };
    wearer.lost = { ...wearer.lost };
    for (const { group, padlock } of lost) wearer.lost[group] = padlock;
    return { ...state, [key]: wearer };
}

export function keepPlacedBy(state: LedgerState, me: number): LedgerState {
    const kept: LedgerState = {};
    for (const [key, wearer] of Object.entries(state)) {
        const padlocks = Object.fromEntries(Object.entries(wearer.padlocks).filter(([, padlock]) => padlock?.placedBy === me));
        if (Object.keys(padlocks).length === 0 && !wearer.lost && !wearer.strict) continue;
        kept[key] = { ...wearer, padlocks };
    }
    return kept;
}

export function pruneLedger(state: LedgerState, max: number = LIMITS.ledgerWearersMax, now?: number): LedgerState {
    if (now !== undefined && Object.values(state).some((w) => now - w.seenAt > LEDGER_EXPIRY_MS)) {
        state = Object.fromEntries(Object.entries(state).filter(([, w]) => now - w.seenAt <= LEDGER_EXPIRY_MS));
    }
    const keys = Object.keys(state);
    if (keys.length <= max) return state;
    const keep = keys.sort((a, b) => state[b].seenAt - state[a].seenAt).slice(0, max);
    return Object.fromEntries(keep.map((k) => [k, state[k]]));
}

function sanitizeStrict(raw: unknown): LedgerStrict | undefined {
    if (!isPlainObject(raw)) return undefined;
    const strict: LedgerStrict = {};
    if (raw.forever === true) strict.forever = true;
    if (isMember(raw.lockedBy)) strict.lockedBy = raw.lockedBy;
    return Object.keys(strict).length > 0 ? strict : undefined;
}

function sanitizePadlocks(raw: unknown): LedgerWearer["padlocks"] {
    const padlocks: LedgerWearer["padlocks"] = {};
    if (!isPlainObject(raw)) return padlocks;
    for (const [group, entry] of Object.entries(raw)) {
        if (!isGroupName(group) || !isPlainObject(entry)) continue;
        if (typeof entry.item !== "string" || !isTime(entry.seenAt)) continue;
        const padlock: LedgerPadlock = { item: entry.item.slice(0, 60), seenAt: entry.seenAt, baseLock: isBaseLock(entry.baseLock) ? entry.baseLock : undefined };
        const look = sanitizeLook(entry.look);
        if (look) padlock.look = look;
        if (isPlainObject(entry.config)) padlock.config = sanitizePublicConfig(entry.config);
        if (isMember(entry.placedBy)) padlock.placedBy = entry.placedBy;
        padlocks[group] = padlock;
    }
    return padlocks;
}

function sanitizeOpened(raw: unknown): LedgerOpened {
    const opened: LedgerOpened = {};
    if (!isPlainObject(raw)) return opened;
    for (const [group, times] of Object.entries(raw)) {
        const kept = isGroupName(group) && Array.isArray(times) ? times.filter(isTime).slice(-OPENED_MAX) : [];
        if (kept.length > 0) opened[group as Group] = kept;
    }
    return opened;
}

export function sanitizeLedger(raw: unknown, max: number = LIMITS.ledgerWearersMax): LedgerState {
    const state: LedgerState = {};
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return state;
    for (const [key, value] of Object.entries(raw)) {
        if (!/^\d{1,12}$/.test(key) || typeof value !== "object" || value === null) continue;
        const wearer = value as Record<string, unknown>;
        if (!isTime(wearer.seenAt) || typeof wearer.padlocks !== "object" || wearer.padlocks === null) continue;
        const padlocks = sanitizePadlocks(wearer.padlocks);
        const lost = sanitizePadlocks(wearer.lost);
        const hasLost = Object.keys(lost).length > 0;
        const strict = sanitizeStrict(wearer.strict);
        if (Object.keys(padlocks).length === 0 && !strict && !hasLost) continue;
        const entry: LedgerWearer = { name: typeof wearer.name === "string" ? wearer.name.slice(0, 60) : "", seenAt: wearer.seenAt, padlocks };
        if (hasLost) entry.lost = lost;
        const touched = Array.isArray(wearer.touched) ? wearer.touched.filter(isTime).slice(-TOUCHED_MAX) : [];
        if (touched.length > 0) entry.touched = touched;
        const opened = sanitizeOpened(wearer.opened);
        if (Object.keys(opened).length > 0) entry.opened = opened;
        if (isTime(wearer.rebaseUntil)) entry.rebaseUntil = wearer.rebaseUntil;
        if (strict) entry.strict = strict;
        state[key] = entry;
    }
    return pruneLedger(state, max);
}
