import type { BlockKind } from "./antiDeaf";
import type { OwnerSetting } from "./ownerSettings";

export type SharedFeature = BlockKind | OwnerSetting | "slots" | "interactionLevel" | "afcLoversLock" | "twoTimers";

// What other players' versions must know before it can be used on them. Add every new request here.
const SINCE: Partial<Record<SharedFeature, string>> = {
    friends: "1.31.0",
    hideFriendsRole: "1.31.0",
    visibleFriends: "1.31.0",
    interactions: "1.31.0",
    interactionsRole: "1.31.0",
    interactionLevel: "1.31.0",
    clothesRole: "1.31.0",
    slots: "1.31.0",
    slotsRole: "1.31.0",
    slotsMembers: "1.31.0",
    afcLoversLock: "1.31.0",
    twoTimers: "1.31.0"
};

export function isNewer(version: string, than: string): boolean {
    const [left, right] = [version, than].map((text) => text.split("-")[0].split(".").map(Number));
    const index = left.findIndex((part, i) => part !== right[i]);
    return index >= 0 && left[index] > (right[index] ?? 0);
}

export function knowsFeature(version: string, feature: SharedFeature): boolean {
    const since = SINCE[feature];
    return since === undefined || !isNewer(since, version);
}
