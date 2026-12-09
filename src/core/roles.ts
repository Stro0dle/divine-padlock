/**
 * Pure permission rules. Nothing here touches Bondage Club globals: callers describe the
 * relationship between the acting player and the wearer with a {@link Relationship}.
 */

/** Base BC lock a Divine Padlock is disguised as. Values are BC asset names. */
export enum BaseLock {
    EXCLUSIVE = "ExclusivePadlock",
    LOVERS = "LoversPadlock",
    OWNER = "OwnerPadlock"
}

/** Display order of base locks. */
export const BASE_LOCKS: readonly BaseLock[] = [BaseLock.EXCLUSIVE, BaseLock.LOVERS, BaseLock.OWNER];

const BASE_LOCK_SET: ReadonlySet<string> = new Set<string>(BASE_LOCKS);

export function isBaseLock(value: unknown): value is BaseLock {
    return typeof value === "string" && BASE_LOCK_SET.has(value);
}

/** Who may put a Divine Padlock on the wearer. */
export enum PutRole {
    PUBLIC = "public",
    FRIEND = "friend",
    WHITELIST = "whitelist",
    LOVER = "lover",
    OWNER = "owner"
}
export const PUT_ROLES: readonly PutRole[] = [PutRole.PUBLIC, PutRole.FRIEND, PutRole.WHITELIST, PutRole.LOVER, PutRole.OWNER];

/** Minimum relationship that always holds the key of a padlock. */
export enum KeyHolderRole {
    PUBLIC = "public",
    FRIEND = "friend",
    WHITELIST = "whitelist",
    FAMILY = "family",
    LOVER = "lover",
    OWNER = "owner"
}
export const KEY_HOLDER_ROLES: readonly KeyHolderRole[] = [
    KeyHolderRole.PUBLIC, KeyHolderRole.FRIEND, KeyHolderRole.WHITELIST,
    KeyHolderRole.FAMILY, KeyHolderRole.LOVER, KeyHolderRole.OWNER
];

/** Who may remotely control the wearer's appearance. */
export enum RemoteRole {
    FRIEND = "friend",
    WHITELIST = "whitelist",
    LOVER = "lover",
    OWNER = "owner"
}
export const REMOTE_ROLES: readonly RemoteRole[] = [RemoteRole.FRIEND, RemoteRole.WHITELIST, RemoteRole.LOVER, RemoteRole.OWNER];

const PUT_ROLE_SET: ReadonlySet<string> = new Set<string>(PUT_ROLES);
const KEY_HOLDER_ROLE_SET: ReadonlySet<string> = new Set<string>(KEY_HOLDER_ROLES);
const REMOTE_ROLE_SET: ReadonlySet<string> = new Set<string>(REMOTE_ROLES);

export const isPutRole = (v: unknown): v is PutRole => typeof v === "string" && PUT_ROLE_SET.has(v);
export const isKeyHolderRole = (v: unknown): v is KeyHolderRole => typeof v === "string" && KEY_HOLDER_ROLE_SET.has(v);
export const isRemoteRole = (v: unknown): v is RemoteRole => typeof v === "string" && REMOTE_ROLE_SET.has(v);

/** Relationship of an acting player towards a wearer. */
export interface Relationship {
    /** The actor is the wearer. */
    isSelf: boolean
    /** Either side has the other on their friend list. */
    isFriend: boolean
    /** The wearer whitelists the actor. */
    isWhitelisted: boolean
    /** The actor is in the wearer's family (BDSM family tree). */
    isFamily: boolean
    /** The actor and the wearer are lovers. */
    isLover: boolean
    /** The actor owns the wearer. */
    isOwner: boolean
}

export const NO_RELATIONSHIP: Readonly<Relationship> = Object.freeze({
    isSelf: false, isFriend: false, isWhitelisted: false, isFamily: false, isLover: false, isOwner: false
});

/**
 * Strength of a relationship. Every role is satisfied by itself and by any stronger
 * relationship (an owner satisfies "lover", a lover satisfies "whitelist", ...).
 */
export function relationshipRank(rel: Relationship): number {
    if (rel.isOwner) return 5;
    if (rel.isLover) return 4;
    if (rel.isFamily) return 3;
    if (rel.isWhitelisted) return 2;
    if (rel.isFriend) return 1;
    return 0;
}

const ROLE_RANK: Readonly<Record<string, number>> = {
    public: 0,
    friend: 1,
    whitelist: 2,
    family: 3,
    lover: 4,
    owner: 5
};

/** Whether `rel` satisfies `role`. Unknown roles are always rejected (fail closed). */
export function meetsRole(role: string, rel: Relationship): boolean {
    const required = ROLE_RANK[role];
    if (required === undefined) return false;
    return relationshipRank(rel) >= required;
}

/** Whether the actor may put a padlock on the wearer. The wearer can always lock themselves. */
export function canPutPadlock(role: PutRole | undefined, rel: Relationship): boolean {
    if (rel.isSelf) return true;
    return meetsRole(role ?? PutRole.PUBLIC, rel);
}

/**
 * Whether the actor holds the key through the padlock's minimum role.
 * The wearer never gets the key from a role (they need to be the padlock owner,
 * be listed by member number, or know the combination).
 */
export function hasKeyByRole(role: KeyHolderRole | undefined, rel: Relationship): boolean {
    if (rel.isSelf) return false;
    return meetsRole(role ?? KeyHolderRole.PUBLIC, rel);
}

/** What happens when the actor turns a padlock's single key on: only its applier then keeps a key. */
export type SoleKeyPermission = "allowed" | "consent" | "denied";

/**
 * Only whoever applied the padlock may give it a single key, never the wearer. Whitelist or any
 * closer relationship does it directly; anyone else (friends included) needs the wearer to accept.
 */
export function soleKeyPermission(rel: Relationship, isApplier: boolean): SoleKeyPermission {
    if (rel.isSelf || !isApplier) return "denied";
    return relationshipRank(rel) >= 2 ? "allowed" : "consent";
}

/** Whether the actor may configure `role` as the padlock's minimum key holder role. */
export function canSetKeyHolderRole(role: KeyHolderRole, rel: Relationship): boolean {
    if (rel.isSelf) return true;
    return meetsRole(role, rel);
}

/** Whether the actor may remotely connect to the wearer. */
export function canRemoteConnect(role: RemoteRole | undefined, rel: Relationship): boolean {
    if (rel.isSelf) return false;
    return meetsRole(role ?? RemoteRole.FRIEND, rel);
}

/**
 * Minimum key holder role enforced by a base lock: a lovers lock needs at least lovers
 * (or owners), an owner lock needs owners, an exclusive lock keeps whatever was chosen.
 */
export function minimumRoleForBaseLock(baseLock: BaseLock, current?: KeyHolderRole): KeyHolderRole {
    if (baseLock === BaseLock.LOVERS) {
        return current === KeyHolderRole.OWNER ? KeyHolderRole.OWNER : KeyHolderRole.LOVER;
    }
    if (baseLock === BaseLock.OWNER) return KeyHolderRole.OWNER;
    return current ?? KeyHolderRole.PUBLIC;
}

/** Whether `role` can be chosen together with `baseLock`. */
export function isRoleCompatibleWithBaseLock(baseLock: BaseLock, role: KeyHolderRole): boolean {
    return minimumRoleForBaseLock(baseLock, role) === role;
}

/** Wearer-side facts that decide whether a base lock can be applied at all. */
export interface WearerLockState {
    hasLovers: boolean
    isOwned: boolean
}

/** Whether `baseLock` is meaningful for the wearer (a lovers lock needs a lover, ...). */
export function isBaseLockApplicable(baseLock: BaseLock, wearer: WearerLockState): boolean {
    switch (baseLock) {
        case BaseLock.EXCLUSIVE: return true;
        case BaseLock.LOVERS: return wearer.hasLovers;
        case BaseLock.OWNER: return wearer.isOwned;
        default: return false;
    }
}

/** Falls back to the exclusive lock when the requested base lock cannot apply. */
export function resolveSafeBaseLock(requested: BaseLock | undefined, wearer: WearerLockState): BaseLock {
    const candidate = requested ?? BaseLock.EXCLUSIVE;
    return isBaseLockApplicable(candidate, wearer) ? candidate : BaseLock.EXCLUSIVE;
}

/** Facts needed to decide whether the actor may switch a padlock to a given base lock. */
export interface BaseLockChangeContext extends WearerLockState {
    isSelf: boolean
    /** The actor applied the padlock. */
    actorIsPadlockOwner: boolean
    /** The actor owns the wearer. */
    actorOwnsWearer: boolean
    /** The actor and the wearer are lovers. */
    isLoverPair: boolean
}

/** Whether the actor may switch the padlock to `baseLock`. */
export function canUseBaseLock(baseLock: BaseLock, ctx: BaseLockChangeContext): boolean {
    if (!ctx.actorIsPadlockOwner && !ctx.actorOwnsWearer) return false;
    switch (baseLock) {
        case BaseLock.EXCLUSIVE:
            return true;
        case BaseLock.LOVERS:
            return ctx.actorOwnsWearer || (ctx.isSelf && ctx.hasLovers) || ctx.isLoverPair;
        case BaseLock.OWNER:
            return ctx.actorOwnsWearer || (ctx.isSelf && ctx.isOwned);
        default:
            return false;
    }
}
