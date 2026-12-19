import { isMember, isName } from "./guards";
export interface CollarLockState {
    collarLockedTo?: number
    collarLockedToName?: string
}

export function collarLockBinds(state: CollarLockState, isFullOwner: (member: number) => boolean): boolean {
    return state.collarLockedTo !== undefined && isFullOwner(state.collarLockedTo);
}


export function sanitizeCollarLock(raw: Record<string, unknown>): CollarLockState {
    if (!isMember(raw.collarLockedTo)) return {};
    return isName(raw.collarLockedToName)
        ? { collarLockedTo: raw.collarLockedTo, collarLockedToName: raw.collarLockedToName }
        : { collarLockedTo: raw.collarLockedTo };
}
