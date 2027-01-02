import { ABSENCE_DAYS, absenceEndsAt } from "@/core/ownerAbsence";
import { strictMinimumEndsAt } from "@/core/strict";
import { playerStrictBlock } from "@/features/padlock/strict/strict";
import { t } from "@/i18n";
import { modStorage } from "@/storage";
import { formatDateTime, memberLabel } from "@/ui/components/labels";
import { ownerAbsent } from "@/features/padlock/strict/ownerAbsence";

export const wearsPadlocks = () => Object.keys(modStorage.padlock.locks ?? {}).length > 0;

export const tp = (key: string, params?: Record<string, string | number>) => t(`settings.padlock.${key}`, params);
export const tx = (key: string) => t(`settings.padlock_editor.${key}`);

export function absenceNote(): string {
    const padlock = modStorage.padlock;
    if (ownerAbsent()) return t("owner_absence.lifted", { days: ABSENCE_DAYS });
    const end = absenceEndsAt(padlock);
    return end === null ? "" : t("owner_absence.until", { date: formatDateTime(end) });
}

export function strictStatus(): string {
    const padlock = modStorage.padlock;
    switch (playerStrictBlock()) {
        case "permanent": return tp("strict_status_permanent");
        case "forced": return tp("strict_status_forced", { name: memberLabel(padlock.strictBy, padlock.strictByName) });
        case "locked": return tp("strict_status_locked", { name: memberLabel(padlock.strictLockedBy, padlock.strictLockedByName) });
        case "minimum": return tp("strict_status_minimum", { date: formatDateTime(strictMinimumEndsAt(padlock)!) });
        case "worn": return tp("strict_tooltip");
        default: return tp("strict_status_free");
    }
}

export const settingsLockedByLabel = () => memberLabel(modStorage.padlock.settingsLockedBy, modStorage.padlock.settingsLockedByName);
export const settingsLockedBy = () => t("owner_settings.wearer_locked", { name: settingsLockedByLabel() });
export const remoteLockedByLabel = () => memberLabel(modStorage.remoteControl.lockedBy, modStorage.remoteControl.lockedByName);
export const remoteLockedBy = () => tp("strict_status_locked", { name: remoteLockedByLabel() });

