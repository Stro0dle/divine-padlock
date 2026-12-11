/** Bridges BC characters to the pure permission model in `core/roles.ts`. */
import {
    BaseLock,
    type BaseLockChangeContext,
    type Relationship,
    type WearerLockState
} from "@/core/roles";
import { afcLoverNumbers } from "@/core/afcLovers";

/** The wearer's own AFC list decides, never the actor's. */
function isAfcLoverOf(wearer: Character, member: number | undefined): boolean {
    return typeof member === "number" && afcLoverNumbers(wearer.OnlineSharedSettings).includes(member);
}

export function relationshipBetween(actor: Character, wearer: Character): Relationship {
    const isSelf = actor.MemberNumber === wearer.MemberNumber;
    return {
        isSelf,
        isFriend: (actor.IsPlayer() && actor.HasOnFriendlist(wearer)) || (wearer.IsPlayer() && wearer.HasOnFriendlist(actor)),
        isWhitelisted: wearer.HasOnWhitelist(actor),
        isFamily: actor.IsInFamilyOfMemberNumber(wearer.MemberNumber ?? -1),
        isLover: actor.IsLoverOfCharacter(wearer) || wearer.IsLoverOfCharacter(actor) || isAfcLoverOf(wearer, actor.MemberNumber),
        isOwner: wearer.IsOwnedByCharacter(actor)
    };
}

/** Works for absent members: uses the player's own lists. */
export function relationshipWithPlayer(memberNumber: number): Relationship {
    return {
        isSelf: memberNumber === Player.MemberNumber,
        isFriend: Player.FriendList?.includes(memberNumber) ?? false,
        isWhitelisted: Player.WhiteList.includes(memberNumber),
        isFamily: Player.IsInFamilyOfMemberNumber(memberNumber),
        isLover: Player.IsLoverOfMemberNumber(memberNumber) || isAfcLoverOf(Player, memberNumber),
        isOwner: Player.IsOwnedByMemberNumber(memberNumber)
    };
}

/** Merges both BC sources of truth. */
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

/** Written on the BC base lock so BC's own checks agree with Divine Padlock. */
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

/** Same as `baseLockChangeContext` on the player, for a member who may be absent. */
export function baseLockContextWithPlayer(member: number, padlockOwner: number): BaseLockChangeContext {
    return {
        ...wearerLockState(Player),
        isSelf: member === Player.MemberNumber,
        actorIsPadlockOwner: member === padlockOwner,
        actorOwnsWearer: Player.IsOwnedByMemberNumber(member),
        isLoverPair: Player.IsLoverOfMemberNumber(member)
    };
}

/** BC's lover / owner rules; only meaningful when the wearer is the player. `actor` may be an absent member's number. */
export function isBaseLockAllowedByPlayerRules(actor: Character | number, baseLock: BaseLock): boolean {
    const member = typeof actor === "number" ? actor : actor.MemberNumber;
    const ownsPlayer = typeof actor === "number" ? Player.IsOwnedByMemberNumber(actor) : Player.IsOwnedByCharacter(actor);
    if (baseLock === BaseLock.LOVERS && ownsPlayer && LogQuery("BlockLoverLockOwner", "LoverRule")) {
        return false;
    }
    if (member === Player.MemberNumber) {
        if (baseLock === BaseLock.OWNER && LogQuery("BlockOwnerLockSelf", "OwnerRule")) return false;
        if (baseLock === BaseLock.LOVERS && LogQuery("BlockLoverLockSelf", "LoverRule")) return false;
    }
    return true;
}
