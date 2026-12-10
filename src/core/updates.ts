/** Validates padlock updates, local or from the network. BC state comes in via {@link UpdateContext}. */
import { LIMITS } from "../config";
import {
    BaseLock,
    allowsMemberNumbers,
    isBaseLock,
    KeyHolderRole,
    minimumRoleForBaseLock,
    type SoleKeyPermission
} from "./roles";
import { CombinationType, isCombinationReset, isCombinationType, isValidCombination } from "./combination";
import { isPenaltyMinutes } from "./timerRules";

/** Only present fields are changed. */
export interface PadlockUpdate {
    baseLock?: BaseLock
    minimumRole?: KeyHolderRole
    memberNumbers?: number[]
    note?: string
    preventCheatCommands?: boolean
    preventCheatButtons?: boolean
    opaque?: boolean
    soleKey?: boolean
    /** ISO date string, `""` removes the timer. */
    unlockTime?: string
    hideTimer?: boolean
    lockOutfit?: boolean
    onlineTimer?: boolean
    removeOnTimer?: boolean
    /** 0 turns the penalty off. */
    penaltyMinutes?: number
    /** `value: ""` removes it. */
    combinationToLock?: {
        type: CombinationType
        value: string
    }
    /** Authorizes a sender who does not hold the key. */
    combinationToUnlock?: string
}

export type SanitizedUpdate = Omit<PadlockUpdate, "combinationToUnlock">;

export interface UpdateContext {
    /** Holds the key or proved the combination. */
    authorized: boolean
    /** Passwords only, cheat protections forced on. */
    strict?: boolean
    current: {
        baseLock?: BaseLock
        minimumRole?: KeyHolderRole
        soleKey?: boolean
    }
    /** Absent: denied. */
    soleKey?: SoleKeyPermission
    canSetRole(role: KeyHolderRole): boolean
    /** Covers permissions, applicability and BC rules. */
    canUseBaseLock(baseLock: BaseLock): boolean
}

/** `soleKeyConsent`: the single key waits for the wearer's answer. */
export type UpdateResult = { valid: false } | { valid: true; data: SanitizedUpdate; soleKeyConsent?: boolean };

export function isStrictCombination(type: CombinationType, value: string): boolean {
    return type === "password" && value.length >= LIMITS.strictPasswordMinLength;
}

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

/** Accepts "123, 456 789"; reports invalid tokens. */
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

/** Unauthorized: rejected whole. Otherwise keeps valid, permitted fields and re-applies base-lock constraints. */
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
    if (typeof update.lockOutfit === "boolean") data.lockOutfit = update.lockOutfit;
    if (typeof update.onlineTimer === "boolean") data.onlineTimer = update.onlineTimer;
    if (typeof update.removeOnTimer === "boolean") data.removeOnTimer = update.removeOnTimer;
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
    if (!allowsMemberNumbers(effectiveBaseLock) && (data.baseLock !== undefined || update.memberNumbers !== undefined)) {
        data.memberNumbers = [];
    }
    return soleKeyConsent ? { valid: true, data, soleKeyConsent } : { valid: true, data };
}
