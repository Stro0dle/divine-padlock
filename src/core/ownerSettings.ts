import { isPutRole } from "./roles";

export const OWNER_SETTINGS = ["padlocksEnabled", "putMinimumRole", "allowStrictLock", "remoteUndo", "antiGarble", "antiGarbleRole", "antiDeafRole", "bcxRole", "notifyOthers"] as const;
export type OwnerSetting = (typeof OWNER_SETTINGS)[number];
export const isOwnerSetting = (value: unknown): value is OwnerSetting => OWNER_SETTINGS.includes(value as OwnerSetting);

export interface SettingsLockState {
    settingsLockedBy?: number
    settingsLockedByName?: string
}

export function settingsLockBinds(state: SettingsLockState, isOwner: (member: number) => boolean): boolean {
    return state.settingsLockedBy !== undefined && isOwner(state.settingsLockedBy);
}

export function isOwnerSettingValue(key: OwnerSetting, value: unknown): boolean {
    return key === "putMinimumRole" || key === "antiGarbleRole" || key === "antiDeafRole" || key === "bcxRole" ? isPutRole(value) : typeof value === "boolean";
}

export interface OwnerSettingContext {
    isOwner(member: number): boolean
    strictLockedBy?: number
    padlocksRequired: boolean
}

export function canSetOwnerSetting(key: OwnerSetting, value: unknown, member: number, ctx: OwnerSettingContext): boolean {
    if (key === "remoteUndo" && member === ctx.strictLockedBy) return true;
    if (!ctx.isOwner(member)) return false;
    return !(key === "padlocksEnabled" && value === false && ctx.padlocksRequired);
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

export function sanitizeSettingsLock(raw: Record<string, unknown>): SettingsLockState {
    if (!isMember(raw.settingsLockedBy)) return {};
    return isName(raw.settingsLockedByName)
        ? { settingsLockedBy: raw.settingsLockedBy, settingsLockedByName: raw.settingsLockedByName }
        : { settingsLockedBy: raw.settingsLockedBy };
}
