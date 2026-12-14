import { cloneDeep } from "lodash-es";
import { LIMITS } from "@/config";
import { copyName, withProfile } from "@/core/profiles";
import type { PadlockProfile } from "@/core/types";
import { t } from "@/i18n";
import { confirmDialog, promptDialog } from "@/sdk/ui/dialogs";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";

export const playerProfiles = (): readonly PadlockProfile[] => modStorage.padlock.profiles ?? [];

export function profilesFull(): boolean {
    if (playerProfiles().length < LIMITS.profilesMax) return false;
    toasts.error({ message: t("toasts.profiles_full", { max: LIMITS.profilesMax }), duration: 4000 });
    return true;
}

export async function askProfileName(current?: string): Promise<string | null> {
    const input = await promptDialog(t("dialogs.name_of_profile"), { value: current, maxLength: LIMITS.profileNameMaxLength });
    const name = input?.slice(0, LIMITS.profileNameMaxLength);
    if (!name || name === current) return null;
    if (playerProfiles().some((p) => p.name === name) && !(await confirmDialog(t("dialogs.confirm_profile_overwriting")))) return null;
    return name;
}

export function storeProfile(profile: PadlockProfile, previous?: string): boolean {
    const next = withProfile(playerProfiles(), profile, LIMITS.profilesMax, previous);
    if (!next) return !profilesFull();
    modStorage.padlock.profiles = next;
    saveStorage();
    return true;
}

export async function renameProfile(profile: PadlockProfile): Promise<boolean> {
    const name = await askProfileName(profile.name);
    return name !== null && storeProfile({ ...profile, name }, profile.name);
}

export function duplicateProfile(profile: PadlockProfile): boolean {
    if (profilesFull()) return false;
    const name = copyName(profile.name, playerProfiles().map((p) => p.name), LIMITS.profileNameMaxLength);
    return storeProfile({ ...cloneDeep(profile), name });
}
