export const ABSENCE_DAYS = 30;

const ABSENCE_MS = ABSENCE_DAYS * 24 * 60 * 60 * 1000;
const SAVE_EVERY_MS = 60 * 60 * 1000;

export interface OwnerAbsenceState {
    ownerSeenAt?: number
    ownerSeenBy?: number
}

export function absenceEndsAt(state: OwnerAbsenceState): number | null {
    return typeof state.ownerSeenAt === "number" ? state.ownerSeenAt + ABSENCE_MS : null;
}

export function absenceElapsed(state: OwnerAbsenceState, now: number | null): boolean {
    const end = absenceEndsAt(state);
    return end !== null && now !== null && now >= end;
}

export function markSeen(state: OwnerAbsenceState, owner: number | undefined, now: number, present: boolean): boolean {
    const seenAt = state.ownerSeenAt;
    const ownerChanged = owner !== undefined && owner !== state.ownerSeenBy;
    const stale = present && seenAt !== undefined && now - seenAt >= SAVE_EVERY_MS;
    if (seenAt !== undefined && seenAt <= now && !ownerChanged && !stale) return false;
    state.ownerSeenAt = now;
    if (owner !== undefined) state.ownerSeenBy = owner;
    return true;
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function sanitizeOwnerAbsence(raw: Record<string, unknown>): OwnerAbsenceState {
    const state: OwnerAbsenceState = {};
    if (typeof raw.ownerSeenAt === "number" && Number.isFinite(raw.ownerSeenAt) && raw.ownerSeenAt > 0) state.ownerSeenAt = raw.ownerSeenAt;
    if (isMember(raw.ownerSeenBy)) state.ownerSeenBy = raw.ownerSeenBy;
    return state;
}

export function mergeOwnerAbsence(target: Record<string, unknown>, copy: Record<string, unknown>): void {
    const mine = sanitizeOwnerAbsence(target);
    const other = sanitizeOwnerAbsence(copy);
    if (other.ownerSeenAt !== undefined && (mine.ownerSeenAt === undefined || other.ownerSeenAt > mine.ownerSeenAt)) {
        target.ownerSeenAt = other.ownerSeenAt;
        if (other.ownerSeenBy !== undefined) target.ownerSeenBy = other.ownerSeenBy;
    }
}
