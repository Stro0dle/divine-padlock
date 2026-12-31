import { antiDeafPermission, type AntiDeafPermission, type BlockedBy } from "./antiDeaf";
import type { PutRole, Relationship, WearerLockState } from "./roles";

export const isInteractionLevel = (value: unknown): value is AllowedInteractions => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 5;

function strictestLevelFor(rel: Relationship): AllowedInteractions {
    if (rel.isOwner) return 5;
    if (rel.isLover && !rel.isAfcLover) return 4;
    return rel.isWhitelisted ? 3 : 1;
}

interface InteractionsState {
    interactionsRole?: PutRole
    blockedBy?: BlockedBy
}

export function interactionsPermission(state: InteractionsState, member: number, rel: Relationship, current: AllowedInteractions, next = current): AntiDeafPermission {
    const permission = antiDeafPermission(state.interactionsRole, rel);
    if (permission !== "consent") return permission;
    const blocker = state.blockedBy?.interactions;
    if (blocker && blocker.member !== member) return "denied";
    return next >= 1 && Math.max(current, next) <= strictestLevelFor(rel) ? "consent" : "denied";
}

export function someoneCanInteract(level: AllowedInteractions, { isOwned, hasLovers }: WearerLockState): boolean {
    if (level === 5) return isOwned;
    return level !== 4 || isOwned || hasLovers;
}
