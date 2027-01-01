import { meetsRole, PutRole, type Relationship } from "./roles";

export type AntiDeafPermission = "direct" | "consent" | "denied";

export const DEFAULT_ANTI_DEAF_ROLE = PutRole.OWNER;

export function antiDeafPermission(role: PutRole | undefined, rel: Relationship): AntiDeafPermission {
    if (rel.isSelf) return "denied";
    if (rel.isOwner) return "direct";
    return meetsRole(role ?? DEFAULT_ANTI_DEAF_ROLE, rel) ? "consent" : "denied";
}

export type BlockKind = "friends" | "garble" | "deaf" | "deafOoc" | "bcx" | "removal" | "cloth" | "interactions";
const BLOCK_KINDS: readonly BlockKind[] = ["friends", "garble", "deaf", "deafOoc", "bcx", "removal", "cloth", "interactions"];
export const BLOCK_FLAGS = { friends: "hideFriends", garble: "antiGarbleOff", deaf: "antiDeafOff", deafOoc: "deafOocOff", bcx: "bcxOff", removal: "itemRemovalOff", cloth: "clothChangesOff", interactions: "interactionsLocked" } as const;
export interface Blocker { member: number; name: string }
export type BlockedBy = Partial<Record<BlockKind, Blocker>>;

export const isBlocker = (value: unknown): value is Blocker => {
    const entry = value as Blocker | null;
    return typeof entry === "object" && entry !== null && Number.isSafeInteger(entry.member) && entry.member >= 0 &&
        typeof entry.name === "string" && entry.name.length <= 50;
};

export function sanitizeBlockedBy(raw: unknown, on: (kind: BlockKind) => boolean): BlockedBy | undefined {
    if (typeof raw !== "object" || raw === null) return undefined;
    const result: BlockedBy = {};
    for (const kind of BLOCK_KINDS) {
        const entry = (raw as Record<string, unknown>)[kind];
        if (on(kind) && isBlocker(entry)) result[kind] = { member: entry.member, name: entry.name };
    }
    return Object.keys(result).length > 0 ? result : undefined;
}

type BlockState = { [K in (typeof BLOCK_FLAGS)[BlockKind]]?: boolean } & { blockedBy?: BlockedBy };

export function setBlock(state: BlockState, kind: BlockKind, on: boolean, by?: Blocker): void {
    const blockedBy = { ...state.blockedBy };
    if (on) state[BLOCK_FLAGS[kind]] = true;
    else delete state[BLOCK_FLAGS[kind]];
    if (on && by) blockedBy[kind] = { member: by.member, name: by.name.slice(0, 50) };
    else delete blockedBy[kind];
    if (Object.keys(blockedBy).length > 0) state.blockedBy = blockedBy;
    else delete state.blockedBy;
}

export function blockedByOther(state: BlockState, kind: BlockKind, self: number): Blocker | undefined {
    const entry = state.blockedBy?.[kind];
    return state[BLOCK_FLAGS[kind]] === true && entry && entry.member !== self ? entry : undefined;
}
