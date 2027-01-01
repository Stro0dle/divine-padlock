import { PADLOCK_ASSET_NAME } from "@/config";
import { onRemoteStorage, saveStorage } from "@/storage";
import { createScopeFlag, hook, hookLoose, hookOptional, HookPriority } from "@/sdk/hooks";
import { BaseLock } from "@/core/roles";
import { sentOpens, type SentItem } from "@/core/sent";
import { isPadlockAsset, PADLOCK_IMAGE } from "../asset";
import { checkPadlocks, onPlayerAppearanceChange, restoreOutfit, restoreSlots } from "../enforcement/enforcement";
import { outfitBeforeChange, restoreProtectedClothes } from "../enforcement/outfitLock";
import { slotsBeforeChange } from "../enforcement/slotLock";
import { explainBlock } from "../antiCheat/explainBlock";
import { batchLock, internalAction, serverSync } from "../guards";
import { groupOf, hasBaseLock, isMarked, mark, unmark } from "../marker";
import { canPutPadlockOn, getPadlockSettings, hasKeyToPadlock, isUltimatePadlock, outfitLockedFor, playerLocks, registerPadlock, removePadlockEntry } from "../registry";
import { sendPutPadlock } from "../network/network";
import { remoteControlState } from "@/features/remoteControl/state";
import { findCharacter, nickname } from "@/sdk/characters";
import { fromServer } from "@/sdk/serverEvents";
import { t } from "@/i18n";

export function markRemoteLocks(C: Character | null | undefined): void {
    if (!C || C.IsPlayer() || !C.UltimatePadlock) return;
    const locks = C.UltimatePadlock.padlock.locks ?? {};
    for (const item of C.Appearance) {
        if (!hasBaseLock(item)) continue;
        if (locks[groupOf(item)]?.item.name === item.Asset.Name) mark(item);
    }
}

function markAllRemoteLocks(): void {
    for (const C of ChatRoomCharacter ?? []) markRemoteLocks(C);
}

function appliedByMemberNumber(appliedBy: unknown): number {
    if (typeof appliedBy === "number" && Number.isSafeInteger(appliedBy)) return appliedBy;
    if (typeof appliedBy === "object" && appliedBy !== null && typeof (appliedBy as Character).MemberNumber === "number") {
        return (appliedBy as Character).MemberNumber!;
    }
    return Player.MemberNumber;
}

const supportsUltimatePadlock = (C: Character | null | undefined) => !!C && (C.IsPlayer() || !!C.UltimatePadlock);

const focusedPadlock = (C: Character | null | undefined): C is Character =>
    !!C?.FocusGroup && supportsUltimatePadlock(C) && isUltimatePadlock(InventoryGet(C, C.FocusGroup.Name), C);

let outfitMemo: { time: number; C: Character; locked: boolean } | null = null;

function outfitLocked(C: Character | null | undefined): boolean {
    if (!C) return false;
    if (outfitMemo?.time === CurrentTime && outfitMemo.C === C) return outfitMemo.locked;
    const locked = outfitLockedFor(Player, C);
    outfitMemo = { time: CurrentTime, C, locked };
    return locked;
}

function registerLockHooks(): void {
    hook("InventoryLock", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [C, itemOrGroup, lock, appliedBy] = args;
        const lockName = typeof lock === "string" ? lock : lock?.Asset?.Name;
        if (lockName !== PADLOCK_ASSET_NAME) return next(args);

        args[2] = BaseLock.EXCLUSIVE as AssetLockType;
        const resolveItem = () => (typeof itemOrGroup === "string" ? InventoryGet(C, itemOrGroup) : itemOrGroup);
        const before = resolveItem();
        if (before) mark(before);
        const result = next(args);
        const item = resolveItem();
        if (!item || !C) return result;
        mark(item);
        const group = groupOf(item);
        if (C.IsPlayer()) {
            if (playerLocks()[group]) return result;
            registerPadlock(group, appliedByMemberNumber(appliedBy));
            if (!batchLock.active) saveStorage();
        } else if (C.UltimatePadlock && !batchLock.active) {
            sendPutPadlock(C, group);
        }
        return result;
    });

    hook("DialogCanUnlock", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, item] = args;
        if (!supportsUltimatePadlock(target) || !isUltimatePadlock(item, target)) return next(args);
        const group = groupOf(item);
        if (!getPadlockSettings(target, group)) return next(args);
        return hasKeyToPadlock(group, Player, target);
    });

    hook("InventoryUnlock", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [target, itemOrGroup] = args;
        const item = typeof itemOrGroup === "string" ? InventoryGet(target, itemOrGroup) : itemOrGroup;
        if (item && isUltimatePadlock(item, target)) {
            unmark(item);
            const group = groupOf(item);
            if (target?.IsPlayer() && playerLocks()[group] && (internalAction.active || hasKeyToPadlock(group, Player, Player))) {
                removePadlockEntry(group, internalAction.active
                    ? { kind: "released_invalid" }
                    : { kind: "unlocked_key", by: Player.MemberNumber });
                saveStorage();
            }
        }
        return next(args);
    });
}

function registerBundleHooks(): void {
    // BC strips unknown properties from outgoing bundles.
    hook("ItemPropertiesCompress", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args);
        if (result && typeof result === "object" && isMarked(args[0])) {
            (result as Record<string, unknown>).UltimatePadlock = true;
        }
        return result;
    });

    hook("ItemPropertiesDecompress", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [item, properties] = args;
        const result = next(args);
        if (item?.Property && hasBaseLock(item) && (properties as Record<string, unknown> | undefined)?.UltimatePadlock === true) {
            mark(item);
        }
        return result;
    });
}

function registerDialogHooks(): void {
    hook("DialogSetStatus", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const C = CharacterGetCurrent();
        const [status] = args;
        if (typeof status === "string" && status.startsWith("This looks like its locked by a") && focusedPadlock(C)) {
            args[0] = C.IsPlayer()
                ? t("bc_status.locked_self")
                : t("bc_status.locked_other", { name: nickname(C) });
        }
        return next(args);
    });

    hook("DialogMenuButtonBuild", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args);
        const [C] = args;
        if (DialogMenuMode === "locked" && Array.isArray(DialogMenuButton) && focusedPadlock(C)) {
            DialogMenuButton = DialogMenuButton.map((button) => (button === "InspectLockDisabled" ? "InspectLock" : button));
            if (!hasKeyToPadlock(C.FocusGroup!.Name as AssetGroupItemName, Player, C)) {
                DialogMenuButton = DialogMenuButton.filter((button) => (button as string) !== "BCX_UnlockDisabled");
            }
        }
        return result;
    });

    // BC compares icons by name on refresh, so pass a plain name.
    hook("DialogGetLockIcon", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [item] = args;
        const C = CharacterGetCurrent();
        if (InventoryItemHasEffect(item, "Lock") && supportsUltimatePadlock(C ?? Player) && isUltimatePadlock(item, C)) {
            return [PADLOCK_ASSET_NAME as InventoryIcon];
        }
        return next(args);
    });

    hook("DialogCanInspectLock", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [item] = args;
        const C = CharacterGetCurrent();
        if (supportsUltimatePadlock(C) && isUltimatePadlock(item, C)) return true;
        return next(args);
    });
}

function registerIconHooks(): void {
    hook("ElementButton.CreateForAsset", HookPriority.OBSERVE, (args, next) => {
        const asset = args[1] && "Asset" in args[1] ? args[1].Asset : args[1];
        if (isPadlockAsset(asset as Asset)) {
            args[4] ??= {};
            args[4].image = PADLOCK_IMAGE;
        }
        return next(args);
    });

    // BC looks for a padlock icon at the asset's preview path.
    hookOptional("ElementButton._ParseIcons", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args) as { iconGrid: HTMLElement; tooltip: [HTMLElement, HTMLElement] } | null;
        if (!result) return result as never;
        for (const img of result.iconGrid.querySelectorAll(`img[data-name="${PADLOCK_ASSET_NAME}"]`)) {
            if (img instanceof HTMLImageElement && img.src !== PADLOCK_IMAGE) img.src = PADLOCK_IMAGE;
        }
        const entry = result.tooltip[1]?.querySelector(`[id$="-icon-li-${PADLOCK_ASSET_NAME}"]`);
        if (entry instanceof HTMLElement) {
            entry.style.backgroundImage = `url("${PADLOCK_IMAGE}")`;
            entry.textContent = "Divine Padlock";
        }
        return result as never;
    });

    hook("DrawPreviewIcons", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const icons = args[0];
        if (Array.isArray(icons)) {
            args[0] = icons.map((icon: InventoryIcon | { name: string }) => (typeof icon === "string" ? icon : icon.name)) as InventoryIcon[];
        }
        return next(args);
    });

    const previewPath = `Assets/Female3DCG/ItemMisc/Preview/${PADLOCK_ASSET_NAME}.png`;
    hook("DrawImageResize", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (args[0] === previewPath) args[0] = PADLOCK_IMAGE;
        return next(args);
    });
}

function registerOutfitHooks(): void {
    hook("DialogCanChangeClothes", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (outfitLocked(CurrentCharacter)) return false;
        return next(args);
    });

    hookOptional("ChatRoomMenuButtonVisualState", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const visual = next(args);
        if (args[0] !== "Dress" || !outfitLocked(Player)) return visual;
        return { ...visual, state: "Blocked" };
    });

    const refuseOwnWardrobe = () => explainBlock("cloth");

    hookOptional("ChatRoomOpenWardrobeScreen", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (outfitLocked(Player)) return refuseOwnWardrobe();
        return next(args);
    });

    hook("CharacterAppearanceLoadCharacter", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (!args[0]?.IsPlayer()) return next(args);
        if (outfitLocked(Player)) return refuseOwnWardrobe();
        return next(args);
    });
}

function registerPermissionHooks(): void {
    hook("DialogInventoryAdd", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [C, item] = args;
        if (isPadlockAsset(item.Asset) && !supportsUltimatePadlock(C)) return;
        return next(args);
    });

    hook("InventoryIsPermissionBlocked", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [C, assetName] = args;
        if (assetName === PADLOCK_ASSET_NAME) return !canPutPadlockOn(Player, C);
        return next(args);
    });

    hook("InventoryTogglePermission", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (isPadlockAsset(args[0]?.Asset)) return undefined as never;
        return next(args);
    });
}

const isPadlockEntry = (entry: unknown): entry is { Tag: string } => {
    const record = entry as Record<string, unknown> | null;
    return !!record && record.AssetName === PADLOCK_ASSET_NAME && typeof record.Tag === "string";
};

function registerChatHooks(): void {
    hook("ServerSend", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, { Dictionary?: unknown[] } | undefined];
        if (command !== "ChatRoomChat" || !Array.isArray(data?.Dictionary) || !data.Dictionary.some(isPadlockEntry)) return next(args);
        const dictionary = data.Dictionary.map((entry) => (isPadlockEntry(entry) ? { Tag: entry.Tag, Text: "Divine Padlock" } : entry));
        (args as unknown[])[1] = { ...data, Dictionary: dictionary };
        return next(args);
    });
}

const characterSync = createScopeFlag();

function onCharacterSync(args: unknown[], next: (args: unknown[]) => unknown): unknown {
    if (characterSync.active) return next(args);
    const data = args[0] as { SourceMemberNumber?: number; Character?: { MemberNumber?: number; Appearance?: unknown } } | undefined;
    const onPlayer = data?.Character?.MemberNumber === Player.MemberNumber;
    const outfit = onPlayer ? outfitBeforeChange(data?.SourceMemberNumber) : null;
    const slots = onPlayer ? slotsBeforeChange(data?.SourceMemberNumber) : null;
    const result = characterSync.run(() => serverSync.run(() => next(args)));
    if (outfit) restoreOutfit(outfit);
    const sent = data?.Character?.Appearance as readonly SentItem[] | undefined;
    const source = fromServer(data) ? findCharacter(data?.SourceMemberNumber) ?? null : null;
    if (onPlayer) onPlayerAppearanceChange(source, Array.isArray(sent) ? (group, name, lock) => sentOpens(sent, group, name, lock) : undefined);
    if (slots) restoreSlots(slots);
    return result;
}

function registerSyncHooks(): void {
    // Async in R134: wait until the room is fully loaded.
    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = serverSync.run(() => next(args));
        return Promise.resolve(result).then(() => {
            markAllRemoteLocks();
            checkPadlocks(Player, true);
            restoreProtectedClothes();
        });
    });

    hookLoose("ChatRoomSyncMemberJoin", HookPriority.OBSERVE, (args, next) => {
        const result = serverSync.run(() => next(args));
        markAllRemoteLocks();
        return result;
    });

    hook("ChatRoomSyncItem", HookPriority.OBSERVE, (args, next) => {
        const data = args[0];
        const onPlayer = data?.Item?.Target === Player.MemberNumber;
        const outfit = onPlayer ? outfitBeforeChange(data.Source, data.Item.Group) : null;
        const slots = onPlayer ? slotsBeforeChange(data.Source) : null;
        const result = serverSync.run(() => next(args));
        if (outfit) restoreOutfit(outfit);
        const source = fromServer(data) ? findCharacter(data.Source) ?? null : null;
        if (onPlayer) onPlayerAppearanceChange(source, (group, name, lock) => sentOpens([data.Item], group, name, lock, data.Item.Group));
        if (slots) restoreSlots(slots);
        return result;
    });

    // R135 routes the server's ChatRoomSyncSingle event to ChatRoomSyncCharacter and never calls ChatRoomSyncSingle.
    hookLoose("ChatRoomSyncCharacter", HookPriority.OBSERVE, onCharacterSync);
    hookOptional("ChatRoomSyncSingle", HookPriority.OBSERVE, onCharacterSync);

    hook("ChatRoomCharacterItemUpdate", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args);
        if (!remoteControlState.interacting && !serverSync.active && args[0]?.IsPlayer()) onPlayerAppearanceChange(Player);
        return result;
    });

    hook("ChatRoomCharacterUpdate", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args);
        if (!remoteControlState.interacting && !internalAction.active && !serverSync.active && args[0]?.IsPlayer()) onPlayerAppearanceChange(Player);
        return result;
    });

    onRemoteStorage(markRemoteLocks);
}

export function registerIntegrationHooks(): void {
    registerLockHooks();
    registerBundleHooks();
    registerDialogHooks();
    registerIconHooks();
    registerOutfitHooks();
    registerPermissionHooks();
    registerChatHooks();
    registerSyncHooks();
}
