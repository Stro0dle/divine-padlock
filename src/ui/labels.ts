/** Translated labels for enum values shown in the UI. */
import { BaseLock } from "@/core/roles";
import { t } from "@/i18n";

/** Works for put, key holder and remote roles (they share their string values). */
export function roleLabel(role: string): string {
    return t(`common.minimum_roles.${role}`);
}

const BASE_LOCK_KEYS: Record<BaseLock, string> = {
    [BaseLock.EXCLUSIVE]: "settings.padlock_editor.base_padlocks.exclusive_padlock",
    [BaseLock.LOVERS]: "settings.padlock_editor.base_padlocks.lovers_padlock",
    [BaseLock.OWNER]: "settings.padlock_editor.base_padlocks.owner_padlock"
};

export function baseLockLabel(baseLock: BaseLock): string {
    return t(BASE_LOCK_KEYS[baseLock]);
}

/** Date and time without seconds, in the player's locale. */
export function formatDateTime(value: string | number | Date): string {
    return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
