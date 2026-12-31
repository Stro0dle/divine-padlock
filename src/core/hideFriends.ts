import { LIMITS } from "@/config";
import { isMember } from "./guards";

const FULL_BLINDNESS = 3;
export const HIDDEN_NUMBER = "######";
const WCE_PRESENCE = /^(?:Now (?:online|offline): |现在(?:在线|离线)：)/;

interface HideFriendsSettings {
    hideFriends?: boolean
    visibleFriends?: number[]
}

export const isFullyBlind = (blindLevel: number): boolean => blindLevel >= FULL_BLINDNESS;

export const friendHidden = (settings: HideFriendsSettings, blindLevel: number, member: number): boolean =>
    settings.hideFriends === true && isFullyBlind(blindLevel) && !settings.visibleFriends?.includes(member);

export const isVisibleFriends = (value: unknown): value is number[] =>
    Array.isArray(value) && value.length <= LIMITS.memberNumbersMax && value.every(isMember);

export function maskPresence(text: string, isHidden: (member: number) => boolean, mask: string): string {
    const prefix = WCE_PRESENCE.exec(text)?.[0];
    if (!prefix) return text;
    return prefix + text.slice(prefix.length).replace(/[^,\s].*? \((\d+|#+)\)(?=, |$)/g, (friend, member) => isHidden(Number(member)) ? mask : friend);
}
