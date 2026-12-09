/**
 * Bridges Bondage Club characters to the pure permission model of `core/roles.ts`.
 */
import {
    BaseLock,
    type BaseLockChangeContext,
    type Relationship,
    type WearerLockState
} from "@/core/roles";

export function relationshipBetween(actor: Character, wearer: Character): Relationship {
    const isSelf = actor.MemberNumber === wearer.MemberNumber;
    return {
        isSelf,
        isFriend: (actor.IsPlayer() && actor.HasOnFriendlist(wearer)) || (wearer.IsPlayer() && wearer.HasOnFriendlist(actor)),
        isWhitelisted: wearer.HasOnWhitelist(actor),
        isFamily: actor.IsInFamilyOfMemberNumber(wearer.MemberNumber ?? -1),
        isLover: actor.IsLoverOfCharacter(wearer) || wearer.IsLoverOfCharacter(actor),
        isOwner: wearer.IsOwnedByCharacter(actor)
    };
}

/** Relationship of a (possibly absent) member towards the player, from the player's own lists. */
export function relationshipWithPlayer(memberNumber: number): Relationship {
    return {
        isSelf: memberNumber === Player.MemberNumber,
        isFriend: Player.FriendList?.includes(memberNumber) ?? false,
        isWhitelisted: Player.WhiteList.includes(memberNumber),
        isFamily: Player.IsInFamilyOfMemberNumber(memberNumber),
        isLover: Player.IsLoverOfMemberNumber(memberNumber),
        isOwner: Player.IsOwnedByMemberNumber(memberNumber)
    };
}

/** Member numbers of the character's lovers (from both BC sources of truth). */
export function loverMemberNumbers(character: Character): number[] {
    const numbers = new Set<number>();
    try {
        for (const value of character.GetLoversNumbers?.() ?? []) {
            const parsed = Number(value);
            if (Number.isInteger(parsed)) numbers.add(parsed);
        }
    } catch {
        // Partial character objects may not support it.
    }
    for (const lover of character.Lovership ?? []) {
        const parsed = Number(lover?.MemberNumber);
        if (Number.isInteger(parsed)) numbers.add(parsed);
    }
    return [...numbers];
}

export function wearerLockState(wearer: Character): WearerLockState {
    return {
        hasLovers: loverMemberNumbers(wearer).length > 0,
        isOwned: typeof wearer.Ownership?.MemberNumber === "number"
    };
}

/** Member number written on the BC base lock so BC's own checks agree with Divine Lockpadlock. */
export function effectiveLockMemberNumber(wearer: Character, owner: number, baseLock: BaseLock): number {
    if (baseLock === BaseLock.LOVERS) {
        const lovers = loverMemberNumbers(wearer);
        if (lovers.includes(owner)) return owner;
        if (lovers.length > 0) return lovers[0];
    }
    if (baseLock === BaseLock.OWNER && typeof wearer.Ownership?.MemberNumber === "number") {
        return wearer.Ownership.MemberNumber;
    }
    return owner;
}

export function baseLockChangeContext(actor: Character, wearer: Character, padlockOwner: number): BaseLockChangeContext {
    return {
        ...wearerLockState(wearer),
        isSelf: actor.MemberNumber === wearer.MemberNumber,
        actorIsPadlockOwner: actor.MemberNumber === padlockOwner,
        actorOwnsWearer: wearer.IsOwnedByCharacter(actor),
        isLoverPair: actor.IsLoverOfCharacter(wearer) || wearer.IsLoverOfCharacter(actor)
    };
}

/** BC's own lover / owner rules (only meaningful when the wearer is the player). */
export function isBaseLockAllowedByPlayerRules(actor: Character, baseLock: BaseLock): boolean {
    if (baseLock === BaseLock.LOVERS && Player.IsOwnedByCharacter(actor) && LogQuery("BlockLoverLockOwner", "LoverRule")) {
        return false;
    }
    if (actor.MemberNumber === Player.MemberNumber) {
        if (baseLock === BaseLock.OWNER && LogQuery("BlockOwnerLockSelf", "OwnerRule")) return false;
        if (baseLock === BaseLock.LOVERS && LogQuery("BlockLoverLockSelf", "LoverRule")) return false;
    }
    return true;
}
