/** The owner changes the wearer's settings and can lock them. Checked on the wearer's side. */
import { canSetOwnerSetting, isOwnerSetting, isOwnerSettingValue, settingsLockBinds, type OwnerSetting } from "@/core/ownerSettings";
import { PutRole } from "@/core/roles";
import { DEFAULT_ANTI_DEAF_ROLE, setBlock, type Blocker } from "@/core/antiDeaf";
import type { ModStorage } from "@/core/types";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";

const REQUEST = "ownerSettings";

type OwnerSettingValue = boolean | PutRole;
type SettingsRequest = { key: OwnerSetting; value: OwnerSettingValue } | { lock: boolean };

const isOwner = (member: number) => Player.IsOwnedByMemberNumber(member);

/** The wearer can't change the owner's settings. */
export function playerSettingsLocked(): boolean {
    return settingsLockBinds(modStorage.padlock, isOwner);
}

export function readOwnerSetting(storage: ModStorage, key: OwnerSetting): OwnerSettingValue {
    const { padlock, remoteControl } = storage;
    switch (key) {
        case "padlocksEnabled": return !!padlock.enabled;
        case "putMinimumRole": return padlock.putMinimumRole ?? PutRole.PUBLIC;
        case "allowStrictLock": return !!padlock.allowStrictLock;
        case "remoteUndo": return !padlock.remoteUndoOff;
        case "antiGarble": return !padlock.antiGarbleOff;
        case "antiGarbleRole": return padlock.antiGarbleRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "antiDeafRole": return padlock.antiDeafRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "bcxRole": return padlock.bcxRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "notifyOthers": return remoteControl.notifyOthers ?? true;
    }
}

function writeOwnerSetting(key: OwnerSetting, value: OwnerSettingValue, by: Blocker): void {
    const { padlock, remoteControl } = modStorage;
    switch (key) {
        case "padlocksEnabled":
            padlock.enabled = value === true;
            break;
        case "putMinimumRole":
            padlock.putMinimumRole = value as PutRole;
            break;
        case "allowStrictLock":
            if (value === true) padlock.allowStrictLock = true;
            else delete padlock.allowStrictLock;
            break;
        case "remoteUndo":
            if (value === true) delete padlock.remoteUndoOff;
            else padlock.remoteUndoOff = true;
            break;
        case "antiGarble":
            setBlock(padlock, "garble", value !== true, by);
            break;
        case "antiGarbleRole":
            padlock.antiGarbleRole = value as PutRole;
            break;
        case "antiDeafRole":
            padlock.antiDeafRole = value as PutRole;
            break;
        case "bcxRole":
            padlock.bcxRole = value as PutRole;
            break;
        case "notifyOthers":
            remoteControl.notifyOthers = value === true;
            break;
    }
}

function applyRequest(data: Record<string, unknown> | undefined, member: number, name: string): boolean {
    const padlock = modStorage.padlock;
    if (typeof data?.lock === "boolean") {
        if (!isOwner(member)) return false;
        if (data.lock) {
            padlock.settingsLockedBy = member;
            padlock.settingsLockedByName = name.slice(0, 50);
        } else {
            delete padlock.settingsLockedBy;
            delete padlock.settingsLockedByName;
        }
        saveStorage();
        toasts.info({ message: t(data.lock ? "owner_settings.locked" : "owner_settings.unlocked", { name }), duration: 5000 });
        return true;
    }
    const key = data?.key;
    const value = data?.value;
    if (!isOwnerSetting(key) || !isOwnerSettingValue(key, value)) return false;
    const ctx = {
        isOwner,
        strictLockedBy: padlock.strictLockedBy,
        padlocksRequired: Object.keys(padlock.locks ?? {}).length > 0 || !!padlock.strict
    };
    if (!canSetOwnerSetting(key, value, member, ctx)) return false;
    writeOwnerSetting(key, value as OwnerSettingValue, { member, name });
    saveStorage();
    toasts.info({ message: t("owner_settings.changed", { name }), duration: 4000 });
    return true;
}

export function registerOwnerSettings(): void {
    onRequest<Record<string, unknown>>(REQUEST, null, (data, sender) => {
        const name = sender.character ? nickname(sender.character) : sender.name;
        return { result: applyRequest(data, sender.memberNumber, name) ? "ok" : "refused" };
    });
}

export async function sendOwnerSetting(target: number, data: SettingsRequest): Promise<boolean> {
    const response = await request<{ result?: unknown }>(REQUEST, {
        target,
        data,
        transport: findCharacter(target) ? "packet" : "beep",
        timeoutMs: 8000
    });
    if (!response.ok || response.data?.result !== "ok") {
        toasts.error({ message: t(response.ok ? "strict_control.refused" : "strict_control.no_answer"), duration: 6000 });
        return false;
    }
    return true;
}
