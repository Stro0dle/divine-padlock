import { isPutRole } from "./roles";
import { isMember, isName } from "./guards";

const OWNER_SETTINGS = ["padlocksEnabled", "putMinimumRole", "allowStrictLock", "remoteUndo", "antiGarble", "antiGarbleRole", "antiDeafRole", "bcxRole", "clothesRole", "changesRole", "notifyOthers"] as const;
const ROLE_SETTINGS: readonly OwnerSetting[] = ["putMinimumRole", "antiGarbleRole", "antiDeafRole", "bcxRole", "clothesRole", "changesRole"];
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
    return isName(raw.settingsLockedByName)
        ? { settingsLockedBy: raw.settingsLockedBy, settingsLockedByName: raw.settingsLockedByName }
        : { settingsLockedBy: raw.settingsLockedBy };
}
