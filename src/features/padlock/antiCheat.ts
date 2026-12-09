/**
 * "Prevent cheat buttons & bypasses" and "prevent cheat commands" options.
 *
 * Every hook here only acts in an external context (not Divine Lockpadlock itself, not an official
 * safeword, not an incoming server sync) and only for padlocks the current player has no key to.
 */
import { BLOCKED_CHEAT_COMMANDS, WARDROBE_GUARD_IGNORED_GROUPS } from "@/config";
import { remoteControlState } from "@/features/remoteControl/state";
import { modStorage, storageOf } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { scheduleRestore } from "./enforcement";
import { logPadlockEvent } from "./eventLog";
import { penalizeCheatAttempt } from "./penalty";
import {
    hadRecentTrustedClick,
    installTrustedClickTracker,
    isExternalContext,
    notifyBypassAttempt,
    restoreCooldown,
    safewordAction
} from "./guards";
import { getPadlockSettings, hasKeyToPadlock, playerLockGroups } from "./registry";
import { blockedCommand } from "@/core/commands";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";

type Group = AssetGroupItemName;
type BundleEntry = { Group?: string; Name?: string; Property?: ItemPropertiesMinimized };

function protectedGroups(target: Character): Group[] {
    const storage = storageOf(target);
    if (!storage?.padlock.enabled) return [];
    if (target.IsPlayer() && restoreCooldown.active) return [];
    return Object.keys(storage.padlock.locks ?? {}) as Group[];
}

/** Whether `group` on `target` is protected against bypasses for the current player. */
export function isGroupProtected(group: Group | string | null | undefined, target: Character | null | undefined): boolean {
    if (!group || !target) return false;
    if (!protectedGroups(target).includes(group as Group)) return false;
    if (!getPadlockSettings(target, group as Group)?.preventCheatButtons) return false;
    return !hasKeyToPadlock(group as Group, Player, target);
}

export function hasProtectedPadlock(target: Character | null | undefined): boolean {
    if (!target) return false;
    return protectedGroups(target).some((group) => isGroupProtected(group, target));
}

function strippedGroups(target: Character, findItem: (group: Group) => { name?: string; locked: boolean } | null): boolean {
    for (const group of protectedGroups(target)) {
        if (!isGroupProtected(group, target)) continue;
        const settings = getPadlockSettings(target, group);
        if (!settings) continue;
        const item = findItem(group);
        if (!item || item.name !== settings.item.name || !item.locked) return true;
    }
    return false;
}

function stripsProtectedLockInAppearance(target: Character): boolean {
    return strippedGroups(target, (group) => {
        const item = InventoryGet(target, group);
        return item ? { name: item.Asset?.Name, locked: !!item.Property?.LockedBy } : null;
    });
}

function stripsProtectedLockInBundle(target: Character, bundle: readonly BundleEntry[]): boolean {
    return strippedGroups(target, (group) => {
        const entry = bundle.find((e) => e?.Group === group);
        return entry ? { name: entry.Name, locked: !!entry.Property?.LockedBy } : null;
    });
}

/**
 * Blocks the call, tells the room and restores the player's padlocks if needed. `penalize`: the
 * attempt cannot come from an ordinary action, so the wearer's own attempts cost the cheat penalty
 * (the guards that guess from a recent click never do).
 */
function block(label: string, target: Character, penalize = true): void {
    notifyBypassAttempt(label, target);
    if (!target.IsPlayer()) return;
    scheduleRestore();
    if (penalize) penalizeCheatAttempt(label);
}

/** Character targeted by an outgoing `ChatRoomCharacterUpdate` packet (identified by CharacterID since R134). */
function characterFromUpdatePacket(payload: Record<string, unknown>): Character | null {
    if (typeof payload.ID !== "string" || payload.ID === "") return null;
    if (payload.ID === Player.CharacterID) return Player;
    return ChatRoomCharacter?.find((c) => c.CharacterID === payload.ID) ?? null;
}

function registerUnlockAndRemoveGuards(): void {
    hook("InventoryUnlock", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, itemOrGroup] = args;
        const group = typeof itemOrGroup === "string" ? itemOrGroup : itemOrGroup?.Asset?.Group?.Name;
        if (isExternalContext() && isGroupProtected(group, target)) return block("unlock button", target);
        return next(args);
    });

    // Release buttons of cheat mods (BCC / UltraBC "release", "total release", ...).
    for (const fn of ["CharacterRelease", "CharacterReleaseTotal", "CharacterReleaseFromLock", "CharacterReleaseNoLock"]) {
        hookOptional(fn, HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
            const target = args[0] as Character | undefined;
            if (target && ServerPlayerIsInChatRoom() && isExternalContext() && hasProtectedPadlock(target)) {
                return block("release button", target);
            }
            return next(args);
        });
    }

    // Every removal path (InventoryRemove, CharacterRelease*, ...) ends in InventoryRemoveItems since R134.
    const removalHook = (args: any[], next: (args: any[]) => any) => {
        const target = args[0] as Character | undefined;
        const items = Array.isArray(args[1]) ? args[1] : [args[1]];
        const groups = items.map((entry: Item | string) => (typeof entry === "string" ? entry : entry?.Asset?.Group?.Name));
        if (target && isExternalContext() && groups.some((group: string | undefined) => isGroupProtected(group, target))) {
            block("remove item button", target);
            return [];
        }
        return next(args);
    };
    if (!hookOptional("InventoryRemoveItems", HookPriority.OVERRIDE_BEHAVIOR, removalHook)) {
        hookOptional("InventoryRemove", HookPriority.OVERRIDE_BEHAVIOR, removalHook);
    }

    hook("InventoryWear", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, , group] = args;
        if (target && isExternalContext()) {
            if (isGroupProtected(group, target)) {
                block("replace locked item", target);
                return InventoryGet(target, group);
            }
            if (target.IsPlayer() && ServerPlayerIsInChatRoom() && !remoteControlState.interacting &&
                !WARDROBE_GUARD_IGNORED_GROUPS.includes(group) &&
                hadRecentTrustedClick() && !Player.CanInteract() && hasProtectedPadlock(Player)) {
                block("external wardrobe button", Player, false);
                return InventoryGet(Player, group);
            }
        }
        return next(args);
    });

    hook("ServerAppearanceLoadFromBundle", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, , bundle] = args;
        if (target && CurrentScreen === "ChatRoom" && ServerPlayerIsInChatRoom() && isExternalContext() &&
            Array.isArray(bundle) && hasProtectedPadlock(target) && stripsProtectedLockInBundle(target, bundle)) {
            block("outfit/appearance override", target, false);
            return false;
        }
        return next(args);
    });

    hook("ChatRoomLeave", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if (ServerPlayerIsInChatRoom() && hadRecentTrustedClick() && isExternalContext() &&
            hasProtectedPadlock(Player) && !ChatRoomCanLeave()) {
            return block("force-leave button", Player, false);
        }
        return next(args);
    });
}

function registerUpdateGuards(): void {
    hook("ChatRoomCharacterItemUpdate", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, group = target?.FocusGroup?.Name] = args;
        if (!remoteControlState.interacting && target && isExternalContext() && isGroupProtected(group, target)) {
            const settings = getPadlockSettings(target, group as Group);
            const item = InventoryGet(target, group as AssetGroupName);
            if (!settings || !item || item.Asset?.Name !== settings.item.name || !item.Property?.LockedBy) {
                return block("item update bypass", target);
            }
        }
        return next(args);
    });

    hook("ChatRoomCharacterUpdate", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target] = args;
        if (!remoteControlState.interacting && target && isExternalContext() &&
            hasProtectedPadlock(target) && stripsProtectedLockInAppearance(target)) {
            return block("character update bypass", target);
        }
        return next(args);
    });

    // Last line of defence: packets sent directly by cheat mods.
    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, unknown];
        if (!isExternalContext() || typeof data !== "object" || data === null) return next(args);
        const payload = data as Record<string, unknown>;

        if (command === "ChatRoomCharacterItemUpdate") {
            const targetNumber = typeof payload.Target === "number" ? payload.Target : undefined;
            const target = targetNumber === Player.MemberNumber ? Player : targetNumber !== undefined ? findCharacter(targetNumber) : null;
            const group = payload.Group as Group | undefined;
            if (target && isGroupProtected(group, target)) {
                const settings = getPadlockSettings(target, group!);
                const property = payload.Property as ItemPropertiesMinimized | undefined;
                if (!settings || payload.Name !== settings.item.name || !property?.LockedBy) {
                    return block("direct item packet bypass", target);
                }
            }
        } else if (command === "ChatRoomCharacterUpdate" && Array.isArray(payload.Appearance)) {
            const target = characterFromUpdatePacket(payload);
            if (target && hasProtectedPadlock(target) && stripsProtectedLockInBundle(target, payload.Appearance as BundleEntry[])) {
                return block("direct character packet bypass", target);
            }
        }
        return next(args);
    });
}

/** Whether the player may leave where they are, by BC's own rules. */
function playerCanLeave(): boolean {
    if (CurrentScreen === "ChatRoom" && ServerPlayerIsInChatRoom()) return ChatRoomCanLeave();
    return CurrentScreen !== "Cell" && Player.CanWalk();
}

function registerCommandGuard(): void {
    hook("CommandExecute", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const command = blockedCommand(args[0], BLOCKED_CHEAT_COMMANDS, {
            padlockProtects: !!modStorage.padlock.enabled &&
                playerLockGroups().some((group) => getPadlockSettings(Player, group)?.preventCheatCommands),
            strict: modStorage.padlock.strict === true,
            // Nothing is blocked while no Divine Lockpadlock is worn, strict mode included.
            wearsPadlock: playerLockGroups().length > 0,
            canLeave: playerCanLeave
        });
        if (!command) return next(args);
        sendAction(`${nickname(Player)} tries ${command}, but the Divine Lockpadlock does not let it through`);
        logPadlockEvent({ kind: "bypass_blocked", detail: command });
        penalizeCheatAttempt(command);
        ChatRoomSendLocal(t("anti_cheat.command_blocked", { command }), 10_000);
        return false;
    });
}

export function registerAntiCheat(): void {
    installTrustedClickTracker();
    // Official safewords must always work.
    for (const fn of ["ChatRoomSafewordRevert", "ChatRoomSafewordRelease"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => safewordAction.run(() => next(args)));
    }
    registerUnlockAndRemoveGuards();
    registerUpdateGuards();
    registerCommandGuard();
}
