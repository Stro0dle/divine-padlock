/**
 * Validation of padlock configuration updates (local edits and network packets alike).
 * The caller resolves everything that needs Bondage Club state into an {@link UpdateContext}.
 */
import { LIMITS } from "../config";
import {
    BaseLock,
    isBaseLock,
    KeyHolderRole,
    minimumRoleForBaseLock,
    type SoleKeyPermission
} from "./roles";
import { CombinationType, isCombinationReset, isCombinationType, isValidCombination } from "./combination";
import { isPenaltyMinutes } from "./timerRules";

/** An update request. Every field is optional: only present fields are changed. */
export interface PadlockUpdate {
    baseLock?: BaseLock
    minimumRole?: KeyHolderRole
    memberNumbers?: number[]
    note?: string
    preventCheatCommands?: boolean
    preventCheatButtons?: boolean
    opaque?: boolean
    /** Only the padlock's applier keeps a key (see {@link UpdateContext.soleKey}). */
    soleKey?: boolean
    /** ISO date string, `""` removes the timer. */
    unlockTime?: string
    hideTimer?: boolean
    /** 0 turns the penalty off. */
    penaltyMinutes?: number
    /** New combination, `value: ""` removes it. */
    combinationToLock?: {
        type: CombinationType
        value: string
    }
    /** Combination proving the sender may edit the padlock without holding the key. */
    combinationToUnlock?: string
}

export type SanitizedUpdate = Omit<PadlockUpdate, "combinationToUnlock">;

export interface UpdateContext {
    /** The sender holds the key or proved the combination. */
    authorized: boolean
    /** The wearer uses strict mode: passwords only, cheat protections cannot be turned off. */
    strict?: boolean
    /** Current effective settings of the padlock. */
    current: {
        baseLock?: BaseLock
        minimumRole?: KeyHolderRole
        soleKey?: boolean
    }
    /** What turning the single key on means for this sender (absent: denied). */
    soleKey?: SoleKeyPermission
    /** Whether the sender may set this key holder role. */
    canSetRole(role: KeyHolderRole): boolean
    /** Whether the sender may switch to this base lock (permissions, applicability and BC rules). */
    canUseBaseLock(baseLock: BaseLock): boolean
}

/** `soleKeyConsent`: the sender asked for the single key, which waits for the wearer's answer. */
export type UpdateResult = { valid: false } | { valid: true; data: SanitizedUpdate; soleKeyConsent?: boolean };

/** Strict mode only accepts passwords of at least `LIMITS.strictPasswordMinLength` characters. */
export function isStrictCombination(type: CombinationType, value: string): boolean {
    return type === "password" && value.length >= LIMITS.strictPasswordMinLength;
}

/** Parses, deduplicates and bounds a list of member numbers. */
export function sanitizeMemberNumbers(values: unknown, max: number = LIMITS.memberNumbersMax): number[] {
    if (!Array.isArray(values)) return [];
    const unique = new Set<number>();
    for (const raw of values) {
        const parsed = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
        if (Number.isSafeInteger(parsed) && parsed >= 0) unique.add(parsed);
        if (unique.size >= max) break;
    }
    return [...unique];
}

/** Parses free text ("123, 456 789") into member numbers; reports invalid tokens. */
export function parseMemberNumbersInput(raw: string): { numbers: number[]; invalid: string[] } {
    const numbers: number[] = [];
    const invalid: string[] = [];
    for (const part of raw.split(/[\s,;]+/).filter(Boolean)) {
        if (/^\d+$/.test(part)) numbers.push(Number.parseInt(part, 10));
        else invalid.push(part);
    }
    return { numbers: sanitizeMemberNumbers(numbers), invalid };
}

/** `""` (no timer) or a parsable date. */
export function isValidUnlockTime(value: unknown): value is string {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (trimmed === "") return true;
    return !Number.isNaN(new Date(trimmed).getTime());
}

export function sanitizeNote(note: string): string {
    return note.slice(0, LIMITS.noteMaxLength);
}

/**
 * Validates an update. Rejected as a whole when the sender is not authorized; otherwise
 * each field is kept only if valid and permitted, and the base lock / role / member number
 * constraints are re-applied.
 */
export function sanitizePadlockUpdate(update: PadlockUpdate, ctx: UpdateContext): UpdateResult {
    if (!ctx.authorized) return { valid: false };
    const data: SanitizedUpdate = {};

    const combination = update.combinationToLock;
    if (combination && isCombinationType(combination.type) && typeof combination.value === "string") {
        if (isCombinationReset(combination.value)) {
            data.combinationToLock = { type: combination.type, value: "" };
        } else if (isValidCombination(combination.type, combination.value) &&
            (!ctx.strict || isStrictCombination(combination.type, combination.value))) {
            data.combinationToLock = { type: combination.type, value: combination.value };
        }
    }

    if (update.minimumRole !== undefined && ctx.canSetRole(update.minimumRole)) {
        data.minimumRole = update.minimumRole;
    }
    if (update.memberNumbers !== undefined) {
        data.memberNumbers = sanitizeMemberNumbers(update.memberNumbers);
    }
    if (update.unlockTime !== undefined && isValidUnlockTime(update.unlockTime)) {
        data.unlockTime = update.unlockTime.trim();
    }
    if (update.baseLock !== undefined && isBaseLock(update.baseLock) && ctx.canUseBaseLock(update.baseLock)) {
        data.baseLock = update.baseLock;
    }
    if (typeof update.note === "string") data.note = sanitizeNote(update.note);
    if (typeof update.preventCheatCommands === "boolean") data.preventCheatCommands = update.preventCheatCommands || !!ctx.strict;
    if (typeof update.preventCheatButtons === "boolean") data.preventCheatButtons = update.preventCheatButtons || !!ctx.strict;
    if (typeof update.opaque === "boolean") data.opaque = update.opaque;
    if (typeof update.hideTimer === "boolean") data.hideTimer = update.hideTimer;
    if (isPenaltyMinutes(update.penaltyMinutes)) data.penaltyMinutes = update.penaltyMinutes;

    // Kept when already on (synced configs replace every field); turning it on needs permission.
    let soleKeyConsent = false;
    if (typeof update.soleKey === "boolean") {
        if (!update.soleKey || ctx.current.soleKey || ctx.soleKey === "allowed") data.soleKey = update.soleKey;
        else if (ctx.soleKey === "consent") soleKeyConsent = true;
    }

    const effectiveBaseLock = data.baseLock ?? ctx.current.baseLock ?? BaseLock.EXCLUSIVE;
    if (data.baseLock !== undefined || data.minimumRole !== undefined) {
        data.minimumRole = minimumRoleForBaseLock(effectiveBaseLock, data.minimumRole ?? ctx.current.minimumRole);
    }
    // Member-number keyholders only make sense on an exclusive lock.
    if (effectiveBaseLock !== BaseLock.EXCLUSIVE && (data.baseLock !== undefined || update.memberNumbers !== undefined)) {
        data.memberNumbers = [];
    }
    return soleKeyConsent ? { valid: true, data, soleKeyConsent } : { valid: true, data };
}
