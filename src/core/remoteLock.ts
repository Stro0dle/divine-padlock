export interface RemoteLockState {
    enabled?: boolean
    lockedBy?: number
    lockedByName?: string
}

export type RemoteLockAction = "on" | "lock" | "unlock" | "role";
export const REMOTE_LOCK_ACTIONS: readonly RemoteLockAction[] = ["on", "lock", "unlock", "role"];

export function remoteLockBinds(state: RemoteLockState, isOwner: (member: number) => boolean): boolean {
    return state.lockedBy !== undefined && isOwner(state.lockedBy);
}

export function canApplyRemoteLock(action: RemoteLockAction, state: RemoteLockState, member: number, isOwner: (member: number) => boolean): boolean {
    if (!isOwner(member)) return false;
    switch (action) {
        case "on":
            return !state.enabled;
        case "lock":
            return !remoteLockBinds(state, isOwner);
        case "unlock":
            return state.lockedBy !== undefined;
        case "role":
            return true;
    }
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

export function sanitizeRemoteLock(raw: Record<string, unknown>): Pick<RemoteLockState, "lockedBy" | "lockedByName"> {
    if (!isMember(raw.lockedBy)) return {};
    return isName(raw.lockedByName) ? { lockedBy: raw.lockedBy, lockedByName: raw.lockedByName } : { lockedBy: raw.lockedBy };
}
