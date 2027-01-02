import { BaseLock } from "@/core/roles";
import type { StrictState } from "@/core/strict";
import { languageTag, t } from "@/i18n";
import { knownName } from "@/sdk/characters";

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

export function memberLabel(member: number | undefined, keptName?: string, wearer: Character = Player): string {
    if (member === undefined) return "—";
    const name = knownName(member, keptName, wearer);
    return name ? `${name} (${member})` : `#${member}`;
}

const UNITS = [["day", 1440], ["hour", 60], ["minute", 1]] as const;

function timeLeft(ms: number): string {
    let minutes = Math.ceil(ms / 60_000);
    const parts: string[] = [];
    for (const [unit, size] of UNITS) {
        const count = Math.floor(minutes / size);
        minutes %= size;
        if (count > 0) parts.push(new Intl.NumberFormat(languageTag(), { style: "unit", unit, unitDisplay: "short" }).format(count));
    }
    return parts.slice(0, 2).join(" ");
}

export function leftLabel(end: number, now: number): string {
    return end > now ? t("settings.padlock_editor.time_left", { time: timeLeft(end - now) }) : "";
}

export function formatDateTime(value: string | number | Date): string {
    return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
