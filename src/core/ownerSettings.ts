import { isPutRole } from "./roles";
import { isMember, isName } from "./guards";
import { isVisibleFriends } from "./hideFriends";

const OWNER_SETTINGS = ["padlocksEnabled", "putMinimumRole", "allowStrictLock", "remoteUndo", "antiGarble", "antiGarbleRole", "antiDeafRole", "bcxRole", "clothesRole", "changesRole", "hideFriendsRole", "visibleFriends", "notifyOthers", "allowedInteractions"] as const;
const ROLE_SETTINGS: readonly OwnerSetting[] = ["putMinimumRole", "antiGarbleRole", "antiDeafRole", "bcxRole", "clothesRole", "changesRole", "hideFriendsRole"];
export type OwnerSetting = (typeof OWNER_SETTINGS)[number];
export type StoredOwnerSetting = Exclude<OwnerSetting, "allowedInteractions" | "visibleFriends">;
export const isOwnerSetting = (value: unknown): value is OwnerSetting => OWNER_SETTINGS.includes(value as OwnerSetting);

export interface SettingsLockState {
    settingsLockedBy?: number
    settingsLockedByName?: string
    lockedInteractions?: AllowedInteractions
}

const isInteractionLevel = (value: unknown): value is AllowedInteractions => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 5;

export function settingsLockBinds(state: SettingsLockState, isOwner: (member: number) => boolean): boolean {
    return state.settingsLockedBy !== undefined && isOwner(state.settingsLockedBy);
}

export function isOwnerSettingValue(key: OwnerSetting, value: unknown): boolean {
    if (key === "allowedInteractions") return isInteractionLevel(value);
    if (key === "visibleFriends") return isVisibleFriends(value);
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
    if (isInteractionLevel(raw.lockedInteractions)) lock.lockedInteractions = raw.lockedInteractions;
    return lock;
}
