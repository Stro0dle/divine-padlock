import { BaseLock } from "@/core/roles";
import type { StrictState } from "@/core/strict";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";

export function roleLabel(role: string): string {
    return t(`common.minimum_roles.${role}`);
}

const BASE_LOCK_KEYS: Record<BaseLock, string> = {
    [BaseLock.EXCLUSIVE]: "settings.padlock_editor.base_padlocks.exclusive_padlock",
    [BaseLock.LOVERS]: "settings.padlock_editor.base_padlocks.lovers_padlock",
    [BaseLock.OWNER]: "settings.padlock_editor.base_padlocks.owner_padlock",
    [BaseLock.MISTRESS]: "settings.padlock_editor.base_padlocks.mistress_padlock"
};

export function baseLockLabel(baseLock: BaseLock): string {
    return t(BASE_LOCK_KEYS[baseLock]);
}

export function strictLabel(state: StrictState): string {
    if (!state.strict) return t("common.off");
    return state.strictPermanent ? t("settings.padlock.strict_permanent_short") : t("common.on");
}

export const interactionLevels = () => Object.values(AllowedInteractions).map((level) => ({ label: t(`settings.allowed_interactions.levels.${level}`), value: level }));

export function memberLabel(member: number | undefined, keptName?: string): string {
    const character = findCharacter(member);
    const name = character ? nickname(character) : keptName;
    return name ? `${name} (${member})` : `#${member}`;
}

export function formatDateTime(value: string | number | Date): string {
    return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
