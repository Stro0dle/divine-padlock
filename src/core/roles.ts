export enum BaseLock {
    EXCLUSIVE = "ExclusivePadlock",
    LOVERS = "LoversPadlock",
    OWNER = "OwnerPadlock",
    MISTRESS = "MistressPadlock"
}

export const BASE_LOCKS: readonly BaseLock[] = [BaseLock.EXCLUSIVE, BaseLock.MISTRESS, BaseLock.LOVERS, BaseLock.OWNER];

export function allowsMemberNumbers(baseLock: BaseLock): boolean {
    return baseLock !== BaseLock.LOVERS && baseLock !== BaseLock.OWNER;
}

const BASE_LOCK_SET: ReadonlySet<string> = new Set<string>(BASE_LOCKS);

export function isBaseLock(value: unknown): value is BaseLock {
    return typeof value === "string" && BASE_LOCK_SET.has(value);
}

export enum PutRole {
    PUBLIC = "public",
    FRIEND = "friend",
    WHITELIST = "whitelist",
    LOVER = "lover",
    OWNER = "owner"
}
export const PUT_ROLES: readonly PutRole[] = [PutRole.PUBLIC, PutRole.FRIEND, PutRole.WHITELIST, PutRole.LOVER, PutRole.OWNER];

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

export interface Relationship {
    isSelf: boolean
    isFriend: boolean
    isWhitelisted: boolean
    isFamily: boolean
    isLover: boolean
    isAfcLover: boolean
    isOwner: boolean
}

export const NO_RELATIONSHIP: Readonly<Relationship> = Object.freeze({
    isSelf: false, isFriend: false, isWhitelisted: false, isFamily: false, isLover: false, isAfcLover: false, isOwner: false
});

function relationshipRank(rel: Relationship): number {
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

export function meetsRole(role: string, rel: Relationship): boolean {
    const required = ROLE_RANK[role];
    if (required === undefined) return false;
    return relationshipRank(rel) >= required;
}

export function canPutPadlock(role: PutRole | undefined, rel: Relationship): boolean {
    if (rel.isSelf) return true;
    return meetsRole(role ?? PutRole.PUBLIC, rel);
}

export function hasKeyByRole(role: KeyHolderRole | undefined, rel: Relationship): boolean {
    if (rel.isSelf) return false;
    return meetsRole(role ?? KeyHolderRole.PUBLIC, rel);
}

export type SoleKeyPermission = "allowed" | "consent" | "denied";

export function soleKeyPermission(rel: Relationship, isApplier: boolean): SoleKeyPermission {
    if (rel.isSelf || !isApplier) return "denied";
    return relationshipRank(rel) >= 2 ? "allowed" : "consent";
}

export function canSetKeyHolderRole(role: KeyHolderRole, rel: Relationship): boolean {
    if (rel.isSelf) return true;
    return meetsRole(role, rel);
}

export function canRemoteConnect(role: RemoteRole | undefined, rel: Relationship): boolean {
    if (rel.isSelf) return false;
    return meetsRole(role ?? RemoteRole.FRIEND, rel);
}

export function minimumRoleForBaseLock(baseLock: BaseLock, current?: KeyHolderRole): KeyHolderRole {
    if (baseLock === BaseLock.LOVERS) {
        return current === KeyHolderRole.OWNER ? KeyHolderRole.OWNER : KeyHolderRole.LOVER;
    }
    if (baseLock === BaseLock.OWNER) return KeyHolderRole.OWNER;
    return current ?? KeyHolderRole.PUBLIC;
}

export function isRoleCompatibleWithBaseLock(baseLock: BaseLock, role: KeyHolderRole): boolean {
    return minimumRoleForBaseLock(baseLock, role) === role;
}

export interface WearerLockState {
    hasLovers: boolean
    hasAfcLovers: boolean
    isOwned: boolean
}

export function isBaseLockApplicable(baseLock: BaseLock, wearer: WearerLockState): boolean {
    switch (baseLock) {
        case BaseLock.LOVERS: return wearer.hasLovers || wearer.hasAfcLovers;
        case BaseLock.OWNER: return wearer.isOwned;
        default: return isBaseLock(baseLock);
    }
}

export function resolveSafeBaseLock(requested: BaseLock | undefined, wearer: WearerLockState): BaseLock {
    const candidate = requested ?? BaseLock.EXCLUSIVE;
    return isBaseLockApplicable(candidate, wearer) ? candidate : BaseLock.EXCLUSIVE;
}

// BC refuses a Lovers padlock from an AFC lover: an Exclusive one is worn instead, with the same keyholders.
export function wornLock(baseLock: BaseLock, wearer: WearerLockState): BaseLock {
    return baseLock === BaseLock.LOVERS && wearer.hasAfcLovers ? BaseLock.EXCLUSIVE : baseLock;
}

export interface BaseLockChangeContext extends WearerLockState {
    isSelf: boolean
    actorIsPadlockOwner: boolean
    actorOwnsWearer: boolean
    isLoverPair: boolean
}

export function canUseBaseLock(baseLock: BaseLock, ctx: BaseLockChangeContext): boolean {
    if (!ctx.actorIsPadlockOwner && !ctx.actorOwnsWearer) return false;
    switch (baseLock) {
        case BaseLock.LOVERS:
            return ctx.actorOwnsWearer || (ctx.isSelf && isBaseLockApplicable(baseLock, ctx)) || ctx.isLoverPair;
        case BaseLock.OWNER:
            return ctx.actorOwnsWearer || (ctx.isSelf && ctx.isOwned);
        default:
            return isBaseLock(baseLock);
    }
}
