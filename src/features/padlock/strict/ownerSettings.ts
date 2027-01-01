import { canSetOwnerSetting, isOwnerSetting, isOwnerSettingValue, settingsLockBinds, type OwnerSetting, type StoredOwnerSetting } from "@/core/ownerSettings";
import { PutRole } from "@/core/roles";
import { DEFAULT_ANTI_DEAF_ROLE, setBlock, type Blocker } from "@/core/antiDeaf";
import type { ModStorage } from "@/core/types";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { chatNotice } from "../chatNotice";

const REQUEST = "ownerSettings";

export type OwnerSettingValue = boolean | PutRole | number[];
type SettingsRequest = { key: OwnerSetting; value: OwnerSettingValue } | { lock: boolean };

const isOwner = (member: number) => Player.IsOwnedByMemberNumber(member);

export function playerSettingsLocked(): boolean {
    return settingsLockBinds(modStorage.padlock, isOwner);
}

export function readOwnerSetting(storage: ModStorage, key: StoredOwnerSetting): boolean | PutRole {
    const { padlock, remoteControl } = storage;
    switch (key) {
        case "padlocksEnabled": return !!padlock.enabled;
        case "putMinimumRole": return padlock.putMinimumRole ?? PutRole.PUBLIC;
        case "allowStrictLock": return !!padlock.allowStrictLock;
        case "remoteUndo": return !padlock.remoteUndoOff;
        case "antiGarble": return !padlock.antiGarbleOff;
        case "hideFriendsRole": return padlock.hideFriendsRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "antiGarbleRole": return padlock.antiGarbleRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "antiDeafRole": return padlock.antiDeafRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "bcxRole": return padlock.bcxRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "clothesRole": return padlock.clothesRole ?? PutRole.PUBLIC;
        case "changesRole": return padlock.changesRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "slotsRole": return padlock.slotsRole ?? DEFAULT_ANTI_DEAF_ROLE;
        case "interactionsRole": return padlock.interactionsRole ?? DEFAULT_ANTI_DEAF_ROLE;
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
        case "hideFriendsRole":
            padlock.hideFriendsRole = value as PutRole;
            break;
        case "visibleFriends":
        case "slotsMembers":
            padlock[key] = value as number[];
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
        case "clothesRole":
            padlock.clothesRole = value as PutRole;
            break;
        case "changesRole":
            padlock.changesRole = value as PutRole;
            break;
        case "slotsRole":
            padlock.slotsRole = value as PutRole;
            break;
        case "notifyOthers":
            remoteControl.notifyOthers = value === true;
            break;
        case "interactionsRole":
            padlock.interactionsRole = value as PutRole;
            break;
    }
}

const OPTION_LABELS: Record<OwnerSetting, () => string> = {
    padlocksEnabled: () => t("settings.padlock.name"),
    putMinimumRole: () => t("settings.padlock.minimum_role_to_put_padlock"),
    allowStrictLock: () => t("settings.padlock.strict_allow_lock"),
    remoteUndo: () => t("settings.padlock.strict_remote_undo"),
    notifyOthers: () => t("settings.remote_control.notify_others"),
    interactionsRole: () => `${t("lock_interactions.title")} · ${t("anti_deaf.role")}`,
    antiGarble: () => t("anti_garble.block"),
    hideFriendsRole: () => `${t("hide_friends.title")} · ${t("anti_deaf.role")}`,
    visibleFriends: () => t("hide_friends.exceptions"),
    antiGarbleRole: () => `${t("anti_garble.title")} · ${t("anti_deaf.role")}`,
    antiDeafRole: () => `${t("anti_deaf.title")} · ${t("anti_deaf.role")}`,
    bcxRole: () => `${t("block_bcx.title")} · ${t("anti_deaf.role")}`,
    clothesRole: () => t("block_cloth_changes.who"),
    slotsRole: () => t("lock_slots.who"),
    slotsMembers: () => t("lock_slots.members"),
    changesRole: () => `${t("block_item_removal.title")} · ${t("anti_deaf.role")}`
};

const optionLabel = (key: OwnerSetting) => OPTION_LABELS[key]();

function valueLabel(key: OwnerSetting, value: OwnerSettingValue): string {
    if (Array.isArray(value)) return value.join(", ") || "—";
    if (typeof value !== "boolean") return t(`common.minimum_roles.${value}`);
    return t(value !== (key === "antiGarble") ? "common.on" : "common.off");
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
        chatNotice(t(data.lock ? "owner_settings.locked" : "owner_settings.unlocked", { name }));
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
    chatNotice(t("owner_settings.changed", { name, option: optionLabel(key), value: valueLabel(key, value as OwnerSettingValue) }));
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
