/** Wearer settings the owner can change. Once the owner locks them, the wearer can't. Checked on the wearer's side. */
import { isPutRole } from "./roles";

export const OWNER_SETTINGS = ["padlocksEnabled", "putMinimumRole", "allowStrictLock", "remoteUndo", "antiGarble", "antiGarbleRole", "antiDeafRole", "bcxRole", "notifyOthers"] as const;
export type OwnerSetting = (typeof OWNER_SETTINGS)[number];
export const isOwnerSetting = (value: unknown): value is OwnerSetting => OWNER_SETTINGS.includes(value as OwnerSetting);

export interface SettingsLockState {
    settingsLockedBy?: number
    /** Name as it was then, shown while that member is away. */
    settingsLockedByName?: string
}

/** Only the current owner's lock binds: a former owner's lapses. */
export function settingsLockBinds(state: SettingsLockState, isOwner: (member: number) => boolean): boolean {
    return state.settingsLockedBy !== undefined && isOwner(state.settingsLockedBy);
}

export function isOwnerSettingValue(key: OwnerSetting, value: unknown): boolean {
    return key === "putMinimumRole" || key === "antiGarbleRole" || key === "antiDeafRole" || key === "bcxRole" ? isPutRole(value) : typeof value === "boolean";
}

export interface OwnerSettingContext {
    isOwner(member: number): boolean
    strictLockedBy?: number
    /** Padlocks worn or strict mode on. */
    padlocksRequired: boolean
}

/** The owner sets all of them; whoever locked strict mode also sets the /rdress undo. */
export function canSetOwnerSetting(key: OwnerSetting, value: unknown, member: number, ctx: OwnerSettingContext): boolean {
    if (key === "remoteUndo" && member === ctx.strictLockedBy) return true;
    if (!ctx.isOwner(member)) return false;
    return !(key === "padlocksEnabled" && value === false && ctx.padlocksRequired);
}

const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

/** For saved data and snapshots received from others. */
export function sanitizeSettingsLock(raw: Record<string, unknown>): SettingsLockState {
    if (!isMember(raw.settingsLockedBy)) return {};
    return isName(raw.settingsLockedByName)
        ? { settingsLockedBy: raw.settingsLockedBy, settingsLockedByName: raw.settingsLockedByName }
        : { settingsLockedBy: raw.settingsLockedBy };
}
