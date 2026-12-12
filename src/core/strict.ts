/**
 * Strict mode rules, enforced by the wearer's client on every request (hidden buttons enforce nothing).
 * Only turning off is restricted: 7-day minimum, not while padlocked, never once permanent.
 * An owner can toggle or lock it; an allowed keyholder can turn it on or lock it with the wearer's consent.
 * Only the locker or owner unlocks.
 * Only a full-collar owner can make it permanent or lift that.
 */

export const STRICT_MIN_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface StrictState {
    strict?: boolean
    /** Trusted ms timestamp. */
    strictSince?: number
    /** The wearer or their owner. */
    strictBy?: number
    /** Names as they were then, shown while that member is away. */
    strictByName?: string
    strictPermanent?: boolean
    strictLockedBy?: number
    strictLockedByName?: string
    /** Wearer's opt-in: keyholders may lock strict mode. */
    allowStrictLock?: boolean
    /** Wearer's choice, frozen with the strict lock: no Undo after a /rdress change. */
    remoteUndoOff?: boolean
}

export interface StrictContext {
    self: number
    /** Trusted time; `null` while unknown, rules then fail closed. */
    now: number | null
    wearsPadlocks: boolean
    isOwner(member: number): boolean
    /** Owner past the trial. */
    isFullOwner(member: number): boolean
}

/** Why the wearer cannot turn strict mode off, most binding first. */
export type StrictBlock = "permanent" | "forced" | "locked" | "minimum" | "worn";

/** Only the current owner binds; a former owner does not. */
export function isForcedByOwner(state: StrictState, ctx: StrictContext): boolean {
    return state.strictBy !== undefined && state.strictBy !== ctx.self && ctx.isOwner(state.strictBy);
}

/** `null` when no minimum applies (owner-forced, old data). */
export function strictMinimumEndsAt(state: StrictState): number | null {
    return state.strict && typeof state.strictSince === "number" ? state.strictSince + STRICT_MIN_DURATION_MS : null;
}

function minimumElapsed(state: StrictState, ctx: StrictContext): boolean {
    const end = strictMinimumEndsAt(state);
    if (end === null) return true;
    return ctx.now !== null && ctx.now >= end;
}

/** `null` if the wearer may turn strict mode off. */
export function wearerStrictBlock(state: StrictState, ctx: StrictContext): StrictBlock | null {
    if (!state.strict) return null;
    if (state.strictPermanent) return "permanent";
    if (isForcedByOwner(state, ctx)) return "forced";
    if (state.strictLockedBy !== undefined) return "locked";
    if (!minimumElapsed(state, ctx)) return "minimum";
    if (ctx.wearsPadlocks) return "worn";
    return null;
}

/** Allowed even while tied up and padlocked. */
export function canMakeStrictPermanent(state: StrictState): boolean {
    return !!state.strict && !state.strictPermanent;
}

/** `permanent`: the state asked for. */
export function ownerCanSetPermanent(state: StrictState, permanent: boolean, member: number, ctx: StrictContext): boolean {
    if (!ctx.isFullOwner(member) || !state.strict) return false;
    return permanent ? !state.strictPermanent : !!state.strictPermanent;
}

export function ownerCanSetStrict(state: StrictState): boolean {
    return !state.strictPermanent;
}

/** With the wearer's consent, asked each time. */
export function keyholderCanTurnOnStrict(state: StrictState): boolean {
    return !!state.allowStrictLock && !state.strict;
}

/** With the wearer's consent, asked each time. */
export function keyholderCanLockStrict(state: StrictState): boolean {
    return !!state.allowStrictLock && !!state.strict && !state.strictPermanent && state.strictLockedBy === undefined;
}

/** Ignores the wearer's keyholder-lock opt-in. */
export function ownerCanLockStrict(state: StrictState): boolean {
    return !!state.strict && !state.strictPermanent && state.strictLockedBy === undefined;
}

export function canUnlockStrict(state: StrictState, member: number, ctx: StrictContext): boolean {
    if (state.strictLockedBy === undefined || state.strictPermanent) return false;
    return member === state.strictLockedBy || ctx.isOwner(member);
}

export function canChangeStrictLockOption(state: StrictState): boolean {
    return state.strictLockedBy === undefined && !state.strictPermanent;
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

/** For saved data and snapshots received from others. */
export function sanitizeStrictState(raw: Record<string, unknown>): StrictState {
    const state: StrictState = {};
    if (raw.allowStrictLock === true) state.allowStrictLock = true;
    if (raw.remoteUndoOff === true) state.remoteUndoOff = true;
    if (raw.strict !== true) return state;
    state.strict = true;
    if (typeof raw.strictSince === "number" && Number.isFinite(raw.strictSince) && raw.strictSince > 0) state.strictSince = raw.strictSince;
    if (isMember(raw.strictBy)) {
        state.strictBy = raw.strictBy;
        if (isName(raw.strictByName)) state.strictByName = raw.strictByName;
    }
    if (raw.strictPermanent === true) state.strictPermanent = true;
    if (isMember(raw.strictLockedBy)) {
        state.strictLockedBy = raw.strictLockedBy;
        if (isName(raw.strictLockedByName)) state.strictLockedByName = raw.strictLockedByName;
    }
    return state;
}

/** Replaces all strict fields of `target`. */
export function assignStrictState(target: StrictState, state: StrictState): void {
    for (const key of STRICT_FIELDS) delete target[key];
    Object.assign(target, state);
}

const STRICT_FIELDS = ["strict", "strictSince", "strictBy", "strictByName", "strictPermanent", "strictLockedBy", "strictLockedByName", "allowStrictLock", "remoteUndoOff"] as const;
