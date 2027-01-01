import { isPutRole } from "./roles";
import { isMember, isMemberList, isName } from "./guards";

const OWNER_SETTINGS = ["padlocksEnabled", "putMinimumRole", "allowStrictLock", "remoteUndo", "antiGarble", "antiGarbleRole", "antiDeafRole", "bcxRole", "clothesRole", "changesRole", "slotsRole", "slotsMembers", "hideFriendsRole", "visibleFriends", "notifyOthers", "interactionsRole"] as const;
const ROLE_SETTINGS: readonly OwnerSetting[] = ["putMinimumRole", "antiGarbleRole", "antiDeafRole", "bcxRole", "clothesRole", "changesRole", "slotsRole", "hideFriendsRole", "interactionsRole"];
export type OwnerSetting = (typeof OWNER_SETTINGS)[number];
export type StoredOwnerSetting = Exclude<OwnerSetting, "visibleFriends" | "slotsMembers">;
export const isOwnerSetting = (value: unknown): value is OwnerSetting => OWNER_SETTINGS.includes(value as OwnerSetting);

export interface SettingsLockState {
    settingsLockedBy?: number
    settingsLockedByName?: string
}

export function settingsLockBinds(state: SettingsLockState, isOwner: (member: number) => boolean): boolean {
    return state.settingsLockedBy !== undefined && isOwner(state.settingsLockedBy);
}

export function isOwnerSettingValue(key: OwnerSetting, value: unknown): boolean {
    if (key === "visibleFriends" || key === "slotsMembers") return isMemberList(value);
    return ROLE_SETTINGS.includes(key) ? isPutRole(value) : typeof value === "boolean";
}

interface OwnerSettingContext {
    isOwner(member: number): boolean
    strictLockedBy?: number
    padlocksRequired: boolean
}

export function canSetOwnerSetting(key: OwnerSetting, value: unknown, member: number, ctx: OwnerSettingContext): boolean {
    if (key === "remoteUndo" && member === ctx.strictLockedBy) return true;
    if (!ctx.isOwner(member)) return false;
    return !(key === "padlocksEnabled" && value === false && ctx.padlocksRequired);
}


export function sanitizeSettingsLock(raw: Record<string, unknown>): SettingsLockState {
    if (!isMember(raw.settingsLockedBy)) return {};
    const lock: SettingsLockState = { settingsLockedBy: raw.settingsLockedBy };
    if (isName(raw.settingsLockedByName)) lock.settingsLockedByName = raw.settingsLockedByName;
    return lock;
}
