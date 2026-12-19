import { PADLOCK_ASSET_NAME } from "@/config";
import { sanitizeLook, type LedgerItemLook, type LedgerPadlock } from "@/core/ledger";
import { sanitizePublicConfig } from "@/core/snapshot";
import { BaseLock } from "@/core/roles";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { toasts } from "@/sdk/ui/toasts";
import { eventTime } from "../clock";
import { canPutPadlockOn, getPadlockSettings } from "../registry";
import { sendPadlockUpdate } from "../network/network";
import type { PadlockUpdateDto } from "../dto";
import { waitFor } from "@/sdk/async";
import { PADLOCK_FLAGS } from "@/core/types";

type Group = AssetGroupItemName;

function relockLockName(wearer: Character, padlock: LedgerPadlock, modAnswers: boolean): string | null {
    if (modAnswers && wearer.UltimatePadlock?.padlock.enabled && canPutPadlockOn(Player, wearer)) return PADLOCK_ASSET_NAME;
    const candidates: string[] = [];
    if (padlock.baseLock === BaseLock.OWNER && DialogCanUseOwnerLockOn(wearer)) candidates.push(BaseLock.OWNER);
    if (padlock.baseLock === BaseLock.LOVERS && DialogCanUseLoverLockOn(wearer)) candidates.push(BaseLock.LOVERS);
    if (padlock.baseLock && padlock.baseLock !== BaseLock.OWNER && padlock.baseLock !== BaseLock.LOVERS) candidates.push(padlock.baseLock);
    candidates.push(BaseLock.EXCLUSIVE);
    return candidates.find((name) => !InventoryIsPermissionBlocked(wearer, name as AssetName, "ItemMisc")) ?? null;
}

const LOCK_PROPERTIES = ["LockedBy", "LockMemberNumber", "LockPickSeed", "CombinationNumber", "Password", "Hint", "LockSet",
    "RemoveTimer", "RemoveItem", "ShowTimer", "EnableRandomInput", "MemberNumberList", "MemberNumberListKeys", "UltimatePadlock"];

export function lookOf(item: Item): LedgerItemLook | undefined {
    const property = { ...(ItemPropertiesCompress(item) as Record<string, unknown>) };
    for (const key of LOCK_PROPERTIES) delete property[key];
    if (Array.isArray(property.Effect)) property.Effect = (property.Effect as string[]).filter((effect) => effect !== "Lock");
    return sanitizeLook({ color: item.Color, craft: item.Craft, property });
}

function putItemBack(wearer: Character, group: Group, padlock: LedgerPadlock): Item | null {
    if (InventoryIsPermissionBlocked(wearer, padlock.item as AssetName, group)) return null;
    const item = ServerBundledItemToAppearanceItem(wearer.AssetFamily, {
        Name: padlock.item,
        Group: group,
        Color: padlock.look?.color,
        Craft: padlock.look?.craft,
        Property: padlock.look?.property
    } as ItemBundle);
    if (!item || item.Asset.Name !== padlock.item || InventoryBlockedOrLimited(wearer, item)) return null;
    wearer.Appearance.push(item);
    CharacterRefresh(wearer, false);
    return InventoryGet(wearer, group);
}

function settingsUpdate(padlock: LedgerPadlock): PadlockUpdateDto | null {
    const config = padlock.config ? sanitizePublicConfig(padlock.config as Record<string, unknown>) : null;
    if (!config) return null;
    const update: PadlockUpdateDto = {
        minimumRole: config.minimumRole,
        memberNumbers: config.memberNumbers ?? [],
        note: config.note ?? "",
        penaltyMinutes: config.penaltyMinutes ?? 0
    };
    for (const flag of PADLOCK_FLAGS) update[flag] = !!config[flag];
    if (config.baseLock) update.baseLock = config.baseLock;
    if (config.unlockTime && new Date(config.unlockTime).getTime() > eventTime()) update.unlockTime = config.unlockTime;
    return update;
}

async function restoreSettings(wearer: Character, group: Group, padlock: LedgerPadlock): Promise<boolean> {
    const update = settingsUpdate(padlock);
    if (!update) return false;
    if (!(await waitFor(() => !!getPadlockSettings(wearer, group), { timeoutMs: 10_000, intervalMs: 250 }))) return false;
    sendPadlockUpdate(wearer, group, update);
    return true;
}

type RelockResult = "sent" | "not_allowed" | "slot_taken" | "already_locked";

function relockItem(wearer: Character, group: Group, padlock: LedgerPadlock, modAnswers: boolean): RelockResult {
    let item = InventoryGet(wearer, group);
    if (item && item.Asset.Name !== padlock.item) return "slot_taken";
    if (item?.Property?.LockedBy) return "already_locked";
    if (!item) {
        item = putItemBack(wearer, group, padlock);
        if (!item) return "not_allowed";
    }
    const lockName = relockLockName(wearer, padlock, modAnswers);
    if (!lockName) return "not_allowed";
    InventoryLock(wearer, item, lockName as AssetLockType, Player);
    if (!InventoryGet(wearer, group)?.Property?.LockedBy) return "not_allowed";
    if (lockName === PADLOCK_ASSET_NAME && !wearer.UltimatePadlock?.padlock.locks?.[group]) {
        void restoreSettings(wearer, group, padlock);
    }
    return "sent";
}

export function autoRelock(memberNumber: number, padlocks: { group: Group; padlock: LedgerPadlock }[], modAnswers: boolean): void {
    if (padlocks.length === 0) return;
    const wearer = findCharacter(memberNumber);
    if (!wearer || !Player.CanInteract() || !ServerChatRoomGetAllowItem(Player, wearer)) return;
    const sent = padlocks.filter(({ group, padlock }) => relockItem(wearer, group, padlock, modAnswers) === "sent").length;
    if (sent === 0) return;
    ChatRoomCharacterUpdate(wearer);
    toasts.info({ message: t("ledger.auto_relocked", { name: nickname(wearer), count: String(sent) }) });
}
