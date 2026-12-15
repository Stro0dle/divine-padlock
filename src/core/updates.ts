import { LIMITS } from "@/config";
import { BaseLock, allowsMemberNumbers, isBaseLock, KeyHolderRole, minimumRoleForBaseLock, type SoleKeyPermission } from "./roles";
import { CombinationType, isCombinationReset, isCombinationType, isValidCombination } from "./combination";
import { isPenaltyMinutes } from "./timerRules";

export interface PadlockUpdate {
    baseLock?: BaseLock
    minimumRole?: KeyHolderRole
    memberNumbers?: number[]
    note?: string
    preventCheatCommands?: boolean
    preventCheatButtons?: boolean
    opaque?: boolean
    soleKey?: boolean
    unlockTime?: string
    hideTimer?: boolean
    lockOutfit?: boolean
    onlineTimer?: boolean
    removeOnTimer?: boolean
    penaltyMinutes?: number
    combinationToLock?: {
        type: CombinationType
        value: string
    }
    combinationToUnlock?: string
}

export type SanitizedUpdate = Omit<PadlockUpdate, "combinationToUnlock">;

export interface UpdateContext {
    authorized: boolean
    strict?: boolean
    current: {
        baseLock?: BaseLock
        minimumRole?: KeyHolderRole
        soleKey?: boolean
    }
    soleKey?: SoleKeyPermission
    canSetRole(role: KeyHolderRole): boolean
    canUseBaseLock(baseLock: BaseLock): boolean
}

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

export function parseMemberNumbersInput(raw: string): { numbers: number[]; invalid: string[] } {
    const numbers: number[] = [];
    const invalid: string[] = [];
    for (const part of raw.split(/[\s,;]+/).filter(Boolean)) {
        if (/^\d+$/.test(part)) numbers.push(Number.parseInt(part, 10));
        else invalid.push(part);
    }
    return { numbers: sanitizeMemberNumbers(numbers), invalid };
}

export function isValidUnlockTime(value: unknown): value is string {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (trimmed === "") return true;
    return !Number.isNaN(new Date(trimmed).getTime());
}

export function sanitizeNote(note: string): string {
    return note.slice(0, LIMITS.noteMaxLength);
}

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
