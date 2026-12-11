/** "Owner can't be changed": both agree to turn it on and off. Kept by the wearer; binds only while that owner still holds the full collar. */

export interface CollarLockState {
    collarLockedTo?: number
    /** Name as it was then, shown while that member is away. */
    collarLockedToName?: string
}

export function collarLockBinds(state: CollarLockState, isFullOwner: (member: number) => boolean): boolean {
    return state.collarLockedTo !== undefined && isFullOwner(state.collarLockedTo);
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

/** For saved data and snapshots received from others. */
export function sanitizeCollarLock(raw: Record<string, unknown>): CollarLockState {
    if (!isMember(raw.collarLockedTo)) return {};
    return isName(raw.collarLockedToName)
        ? { collarLockedTo: raw.collarLockedTo, collarLockedToName: raw.collarLockedToName }
        : { collarLockedTo: raw.collarLockedTo };
}
