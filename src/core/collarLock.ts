export interface CollarLockState {
    collarLockedTo?: number
    collarLockedToName?: string
}

export function collarLockBinds(state: CollarLockState, isFullOwner: (member: number) => boolean): boolean {
    return state.collarLockedTo !== undefined && isFullOwner(state.collarLockedTo);
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

export function sanitizeCollarLock(raw: Record<string, unknown>): CollarLockState {
    if (!isMember(raw.collarLockedTo)) return {};
    return isName(raw.collarLockedToName)
        ? { collarLockedTo: raw.collarLockedTo, collarLockedToName: raw.collarLockedToName }
        : { collarLockedTo: raw.collarLockedTo };
}
