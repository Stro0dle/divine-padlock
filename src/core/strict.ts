export const STRICT_MIN_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface StrictState {
    strict?: boolean
    strictSince?: number
    strictBy?: number
    strictByName?: string
    strictPermanent?: boolean
    strictLockedBy?: number
    strictLockedByName?: string
    allowStrictLock?: boolean
    remoteUndoOff?: boolean
}

export interface StrictContext {
    self: number
    now: number | null
    wearsPadlocks: boolean
    ownerAbsent?: boolean
    isOwner(member: number): boolean
    isFullOwner(member: number): boolean
}

export type StrictBlock = "permanent" | "forced" | "locked" | "minimum" | "worn";

export function isForcedByOwner(state: StrictState, ctx: StrictContext): boolean {
    return state.strictBy !== undefined && state.strictBy !== ctx.self && ctx.isOwner(state.strictBy);
}

export function strictMinimumEndsAt(state: StrictState): number | null {
    return state.strict && typeof state.strictSince === "number" ? state.strictSince + STRICT_MIN_DURATION_MS : null;
}

function minimumElapsed(state: StrictState, ctx: StrictContext): boolean {
    const end = strictMinimumEndsAt(state);
    if (end === null) return true;
    return ctx.now !== null && ctx.now >= end;
}

export function wearerStrictBlock(state: StrictState, ctx: StrictContext): StrictBlock | null {
    if (!state.strict) return null;
    if (state.strictPermanent && !ctx.ownerAbsent) return "permanent";
    if (isForcedByOwner(state, ctx) && !ctx.ownerAbsent) return "forced";
    if (state.strictLockedBy !== undefined && !(ctx.ownerAbsent && ctx.isOwner(state.strictLockedBy))) return "locked";
    if (!minimumElapsed(state, ctx)) return "minimum";
    if (ctx.wearsPadlocks) return "worn";
    return null;
}

export function canMakeStrictPermanent(state: StrictState): boolean {
    return !!state.strict && !state.strictPermanent;
}

export function ownerCanSetPermanent(state: StrictState, permanent: boolean, member: number, ctx: StrictContext): boolean {
    if (!ctx.isFullOwner(member) || !state.strict) return false;
    return permanent ? !state.strictPermanent : !!state.strictPermanent;
}

export function ownerCanSetStrict(state: StrictState): boolean {
    return !state.strictPermanent;
}

export function keyholderCanTurnOnStrict(state: StrictState): boolean {
    return !!state.allowStrictLock && !state.strict;
}

export function keyholderCanLockStrict(state: StrictState): boolean {
    return !!state.allowStrictLock && !!state.strict && !state.strictPermanent && state.strictLockedBy === undefined;
}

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

export function assignStrictState(target: StrictState, state: StrictState): void {
    for (const key of STRICT_FIELDS) delete target[key];
    Object.assign(target, state);
}

const STRICT_FIELDS = ["strict", "strictSince", "strictBy", "strictByName", "strictPermanent", "strictLockedBy", "strictLockedByName", "allowStrictLock", "remoteUndoOff"] as const;
