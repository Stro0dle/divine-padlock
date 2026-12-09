/**
 * Strict mode rules (pure). The wearer's client applies them to every request, wherever it
 * comes from: hiding a button is never what enforces a rule.
 *
 * - The wearer turns strict mode on; it then stays on for at least 7 days and while a padlock
 *   is worn.
 * - Turning it on, or making it permanent, is always possible, even tied up and padlocked:
 *   only turning it off is restricted. Once permanent, nobody can turn it off, not even the owner.
 * - The wearer's BC owner can turn it on and off at will (unless permanent). While turned on
 *   by the owner, only the owner can turn it off. The owner can also lock it whatever the
 *   wearer chose: only the owner can unlock it then.
 * - If the wearer allows it, a keyholder can lock it: only that keyholder or the owner can
 *   unlock it.
 */

/** Minimum time strict mode stays on after the wearer turns it on. */
export const STRICT_MIN_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface StrictState {
    strict?: boolean
    /** Trusted time (ms) strict mode was turned on. */
    strictSince?: number
    /** Member number of whoever turned it on (the wearer or their owner). */
    strictBy?: number
    /** Chosen by the wearer: nobody can turn strict mode off any more. */
    strictPermanent?: boolean
    /** Keyholder who locked strict mode. */
    strictLockedBy?: number
    /** Wearer's option: keyholders may lock strict mode. */
    allowStrictLock?: boolean
}

export interface StrictContext {
    /** The wearer's member number. */
    self: number
    /** Trusted current time, `null` while unknown (rules then fail closed). */
    now: number | null
    wearsPadlocks: boolean
    /** Whether `member` is the wearer's BC owner right now. */
    isOwner(member: number): boolean
}

/** Why the wearer cannot turn strict mode off, most binding first. */
export type StrictBlock = "permanent" | "forced" | "locked" | "minimum" | "worn";

/** Turned on by the wearer's current owner (a former owner no longer binds the wearer). */
export function isForcedByOwner(state: StrictState, ctx: StrictContext): boolean {
    return state.strictBy !== undefined && state.strictBy !== ctx.self && ctx.isOwner(state.strictBy);
}

/** When the 7-day minimum ends; `null` when no minimum applies (forced by an owner, old data). */
export function strictMinimumEndsAt(state: StrictState): number | null {
    return state.strict && typeof state.strictSince === "number" ? state.strictSince + STRICT_MIN_DURATION_MS : null;
}

function minimumElapsed(state: StrictState, ctx: StrictContext): boolean {
    const end = strictMinimumEndsAt(state);
    if (end === null) return true;
    return ctx.now !== null && ctx.now >= end;
}

/** What keeps the wearer from turning strict mode off, or `null` if they can. */
export function wearerStrictBlock(state: StrictState, ctx: StrictContext): StrictBlock | null {
    if (!state.strict) return null;
    if (state.strictPermanent) return "permanent";
    if (isForcedByOwner(state, ctx)) return "forced";
    if (state.strictLockedBy !== undefined) return "locked";
    if (!minimumElapsed(state, ctx)) return "minimum";
    if (ctx.wearsPadlocks) return "worn";
    return null;
}

/** The wearer may make strict mode permanent whenever it is on (tied up and padlocked included). */
export function canMakeStrictPermanent(state: StrictState): boolean {
    return !!state.strict && !state.strictPermanent;
}

/** The owner turns strict mode on or off: always, unless the wearer made it permanent. */
export function ownerCanSetStrict(state: StrictState): boolean {
    return !state.strictPermanent;
}

/** A keyholder may lock strict mode (the wearer allowed it, and it is on and not locked yet). */
export function keyholderCanLockStrict(state: StrictState): boolean {
    return !!state.allowStrictLock && !!state.strict && !state.strictPermanent && state.strictLockedBy === undefined;
}

/** The owner may lock strict mode, whether or not the wearer allows keyholder locks. */
export function ownerCanLockStrict(state: StrictState): boolean {
    return !!state.strict && !state.strictPermanent && state.strictLockedBy === undefined;
}

/** The keyholder who locked strict mode, or the owner, may unlock it. */
export function canUnlockStrict(state: StrictState, member: number, ctx: StrictContext): boolean {
    if (state.strictLockedBy === undefined || state.strictPermanent) return false;
    return member === state.strictLockedBy || ctx.isOwner(member);
}

/** The wearer may stop allowing keyholder locks, except while one holds. */
export function canChangeStrictLockOption(state: StrictState): boolean {
    return state.strictLockedBy === undefined && !state.strictPermanent;
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** Keeps only well-formed strict fields (saved data and snapshots received from others). */
export function sanitizeStrictState(raw: Record<string, unknown>): StrictState {
    const state: StrictState = {};
    if (raw.allowStrictLock === true) state.allowStrictLock = true;
    if (raw.strict !== true) return state;
    state.strict = true;
    if (typeof raw.strictSince === "number" && Number.isFinite(raw.strictSince) && raw.strictSince > 0) state.strictSince = raw.strictSince;
    if (isMember(raw.strictBy)) state.strictBy = raw.strictBy;
    if (raw.strictPermanent === true) state.strictPermanent = true;
    if (isMember(raw.strictLockedBy)) state.strictLockedBy = raw.strictLockedBy;
    return state;
}

/** Copies the strict fields of `state` (and drops those of `target`). */
export function assignStrictState(target: StrictState, state: StrictState): void {
    for (const key of STRICT_FIELDS) delete target[key];
    Object.assign(target, state);
}

const STRICT_FIELDS = ["strict", "strictSince", "strictBy", "strictPermanent", "strictLockedBy", "allowStrictLock"] as const;
