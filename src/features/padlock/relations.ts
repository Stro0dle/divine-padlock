import { BaseLock, resolveSafeBaseLock, wornLock, type BaseLockChangeContext, type Relationship, type WearerLockState } from "@/core/roles";
import { afcLoverNumbers } from "@/core/afcLovers";
import { knowsFeature } from "@/core/featureVersions";

function isAfcLoverOf(wearer: Character, member: number | undefined): boolean {
    return typeof member === "number" && afcLoverNumbers(wearer.OnlineSharedSettings).includes(member);
}

export function relationshipBetween(actor: Character, wearer: Character): Relationship {
    const isSelf = actor.MemberNumber === wearer.MemberNumber;
    const isBcLover = actor.IsLoverOfCharacter(wearer) || wearer.IsLoverOfCharacter(actor);
    const isAfcLover = !isBcLover && isAfcLoverOf(wearer, actor.MemberNumber);
    return {
        isSelf,
        isFriend: (actor.IsPlayer() && actor.HasOnFriendlist(wearer)) || (wearer.IsPlayer() && wearer.HasOnFriendlist(actor)),
        isWhitelisted: wearer.HasOnWhitelist(actor),
        isFamily: actor.IsInFamilyOfMemberNumber(wearer.MemberNumber ?? -1),
        isLover: isBcLover || isAfcLover,
        isAfcLover,
        isOwner: wearer.IsOwnedByCharacter(actor)
    };
}

export function relationshipWithPlayer(memberNumber: number): Relationship {
    const isBcLover = Player.IsLoverOfMemberNumber(memberNumber);
    const isAfcLover = !isBcLover && isAfcLoverOf(Player, memberNumber);
    return {
        isSelf: memberNumber === Player.MemberNumber,
        isFriend: Player.FriendList?.includes(memberNumber) ?? false,
        isWhitelisted: Player.WhiteList.includes(memberNumber),
        isFamily: Player.IsInFamilyOfMemberNumber(memberNumber),
        isLover: isBcLover || isAfcLover,
        isAfcLover,
        isOwner: Player.IsOwnedByMemberNumber(memberNumber)
    };
}

function loverMemberNumbers(character: Character): number[] {
    const numbers = new Set<number>();
    try {
        for (const value of character.GetLoversNumbers?.() ?? []) {
            const parsed = Number(value);
            if (Number.isInteger(parsed)) numbers.add(parsed);
        }
    } catch {
    }
    for (const lover of character.Lovership ?? []) {
        const parsed = Number(lover?.MemberNumber);
        if (Number.isInteger(parsed)) numbers.add(parsed);
    }
    return [...numbers];
}

function knowsAfcLoversLock(wearer: Character): boolean {
    return wearer.IsPlayer() || !wearer.UltimatePadlock || knowsFeature(wearer.UltimatePadlock.version, "afcLoversLock");
}

export function wearerLockState(wearer: Character): WearerLockState {
    return {
        hasLovers: loverMemberNumbers(wearer).length > 0,
        hasAfcLovers: knowsAfcLoversLock(wearer) && afcLoverNumbers(wearer.OnlineSharedSettings).length > 0,
        isOwned: typeof wearer.Ownership?.MemberNumber === "number"
    };
}

export function wornLockOn(wearer: Character, requested: BaseLock | undefined): BaseLock {
    const state = wearerLockState(wearer);
    return wornLock(resolveSafeBaseLock(requested, state), state);
}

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
    const { isLover, isAfcLover } = relationshipBetween(actor, wearer);
    return {
        ...wearerLockState(wearer),
        isSelf: actor.MemberNumber === wearer.MemberNumber,
        actorIsPadlockOwner: actor.MemberNumber === padlockOwner,
        actorOwnsWearer: wearer.IsOwnedByCharacter(actor),
        isLoverPair: isLover && (!isAfcLover || knowsAfcLoversLock(wearer))
    };
}

export function baseLockContextWithPlayer(member: number, padlockOwner: number): BaseLockChangeContext {
    return {
        ...wearerLockState(Player),
        isSelf: member === Player.MemberNumber,
        actorIsPadlockOwner: member === padlockOwner,
        actorOwnsWearer: Player.IsOwnedByMemberNumber(member),
        isLoverPair: relationshipWithPlayer(member).isLover
    };
}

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
