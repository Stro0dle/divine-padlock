import { LIMITS } from "@/config";
import { isMember } from "./guards";

export interface HideFriendsSettings {
    hideFriends?: boolean
    visibleFriends?: number[]
}

export const friendsHidden = (settings: HideFriendsSettings, blindLevel: number): boolean =>
    settings.hideFriends === true && blindLevel >= 3;

export const friendHidden = (settings: HideFriendsSettings, blindLevel: number, member: number): boolean =>
    friendsHidden(settings, blindLevel) && !settings.visibleFriends?.includes(member);

export function sanitizeVisibleFriends(raw: unknown): number[] {
    return Array.isArray(raw) ? [...new Set(raw.filter(isMember))].slice(0, LIMITS.memberNumbersMax) : [];
}

export const isVisibleFriends = (raw: unknown): raw is number[] =>
    Array.isArray(raw) && raw.length <= LIMITS.memberNumbersMax && raw.every(isMember);
