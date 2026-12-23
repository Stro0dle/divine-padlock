import { BLOCKED_CHEAT_COMMANDS, WARDROBE_GUARD_IGNORED_GROUPS } from "@/config";
import { remoteControlState } from "@/features/remoteControl/state";
import { modStorage, repairSave, saveWasEdited } from "@/storage";
import { createScopeFlag, hook, hookOptional, HookPriority } from "@/sdk/hooks";
import { pulse } from "@/sdk/pulse";
import { announce, repeated } from "../announce";
import { logPadlockEvent } from "../eventLog";
import { penalizeCheatAttempt } from "../enforcement/penalty";
import { hadRecentTrustedClick, installTrustedClickTracker, isExternalContext, safewordAction } from "../guards";
import { getPadlockSettings, outfitLockedFor, playerCheatsBlocked, playerLockGroups } from "../registry";
import { blockedCommand } from "@/core/commands";
import { t } from "@/i18n";
import { findRoomCharacter, nickname } from "@/sdk/characters";
import { isGroupProtected, hasProtectedPadlock, stripsProtectedLockInBundle, block, ownerRuleMessage, bcExit, consoleCheat, refuseForPadlock, removesOwnerCollar, keepDifficulty } from "./protection";
import { registerUpdateGuards, guardSocket } from "./socketGuards";
import { boundUnderPadlock, registerSenseGuards, removalBlockedWhileBound } from "./senseGuards";

const bcRemoval = createScopeFlag();

// Struggling out, expired timers and item swaps also end in InventoryRemoveItems.
function registerBcRemovals(): void {
    for (const fn of ["DialogStruggleStop", "StruggleChatRoomSuccess", "TimerInventoryRemove", "InventoryWearItems"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => bcRemoval.run(() => next(args)));
    }
    hook("CharacterAppearanceSetItem", HookPriority.TOP, (args, next) => (args[2] ? bcRemoval.run(() => next(args)) : next(args)));
}

function keepsRestraints(target: Character): boolean {
    return target.IsPlayer() && ServerPlayerIsInChatRoom() && !bcRemoval.active && !ownerRuleMessage.active && removalBlockedWhileBound();
}

function registerRemovalGuards(): void {
    registerBcRemovals();
    hook("InventoryUnlock", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, itemOrGroup] = args;
        const group = typeof itemOrGroup === "string" ? itemOrGroup : itemOrGroup?.Asset?.Group?.Name;
        if (isExternalContext() && isGroupProtected(group, target)) return block("unlock button", target);
        return next(args);
    });

    // Since R134 every removal path, CharacterRelease* included, ends in InventoryRemoveItems.
    const removalHook = (args: any[], next: (args: any[]) => any) => {
        const target = args[0] as Character | undefined;
        const items: (Item | string)[] = Array.isArray(args[1]) ? args[1] : [args[1]];
        if (!target || !isExternalContext()) return next(args);
        if (removesOwnerCollar(target, items)) {
            consoleCheat("SlaveCollar");
            return [];
        }
        const unlocked = items.filter((entry) => !isGroupProtected(typeof entry === "string" ? entry : entry?.Asset?.Group?.Name, target));
        const removable = keepsRestraints(target) ? unlocked.filter((entry) => !(typeof entry === "string" ? InventoryGet(target, entry as AssetGroupName) : entry)?.Asset?.IsRestraint) : unlocked;
        if (removable.length === items.length) return next(args);
        block("remove item button", target, unlocked.length < items.length);
        return removable.length ? next([target, removable, ...args.slice(2)]) : [];
    };
    if (!hookOptional("InventoryRemoveItems", HookPriority.OVERRIDE_BEHAVIOR, removalHook)) {
        hookOptional("InventoryRemove", HookPriority.OVERRIDE_BEHAVIOR, removalHook);
    }
}

function changeBlockedWhileBound(group: string): boolean {
    if (WARDROBE_GUARD_IGNORED_GROUPS.includes(group) || !boundUnderPadlock()) return false;
    const restraint = group.startsWith("Item");
    if (restraint && !InventoryGet(Player, group as AssetGroupName)) return false;
    return modStorage.padlock[restraint ? "itemChangesOff" : "clothChangesOff"] === true;
}

function registerWearGuards(): void {
    hook("InventoryWear", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, , group] = args;
        if (!target || !isExternalContext()) return next(args);
        if (isGroupProtected(group, target)) {
            block("replace locked item", target);
            return InventoryGet(target, group);
        }
        if (target.IsPlayer() && ServerPlayerIsInChatRoom() && !remoteControlState.interacting && hadRecentTrustedClick() && changeBlockedWhileBound(group)) {
            block("external wardrobe button", Player, false);
            return InventoryGet(Player, group);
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
}

function registerExitGuards(): void {
    const strict = () => modStorage.padlock.strict === true;
    hookOptional("DialogCanCallMaids", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => !strict() && next(args));
    hookOptional("DialogCallMaids", HookPriority.TOP, (args, next) => (strict() ? undefined : bcExit.run(() => next(args))));
    for (const fn of ["WheelFortuneIsolationCell", "ServerHandleLeashBeep", "ChatSearchResponse", "ChatRoomSync", "ChatRoomSyncRoomProperties"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => bcExit.run(() => next(args)));
    }

    hook("ChatRoomLeave", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if (ServerPlayerIsInChatRoom() && hadRecentTrustedClick() && isExternalContext() &&
            !bcExit.active && !ownerRuleMessage.active &&
            hasProtectedPadlock(Player) && !ChatRoomCanLeave()) {
            return block("force-leave button", Player, false);
        }
        return next(args);
    });
}

function registerOwnerGuards(): void {
    hook("ChatRoomMessage", HookPriority.OBSERVE, (args, next) => {
        const data = args[0];
        const rule = data?.Type === "Hidden" && typeof data.Content === "string" && data.Content.startsWith("OwnerRule");
        return rule ? ownerRuleMessage.run(() => next(args)) : next(args);
    });
    hook("LogAdd", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [name, group] = args;
        if (name === "ReleasedCollar" && group === "OwnerRule" && !ownerRuleMessage.active && Player.IsOwned() && playerCheatsBlocked()) {
            return consoleCheat("ReleasedCollar");
        }
        return next(args);
    });
    hookOptional("PreferenceSubscreenDifficultyConfirm", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if (PreferenceDifficultyLevel !== null && PreferenceDifficultyLevel < Player.GetDifficulty() && playerCheatsBlocked()) {
            return refuseForPadlock();
        }
        return next(args);
    });
}

function watchConsoleTampering(): void {
    if (saveWasEdited()) logPadlockEvent({ kind: "bypass_blocked", detail: "save edited while the addon was off" });
    keepDifficulty();
    pulse(() => {
        guardSocket();
        repairSave();
        keepDifficulty();
    }, 1_000);
}

function playerCanLeave(): boolean {
    if (CurrentScreen === "ChatRoom" && ServerPlayerIsInChatRoom()) return ChatRoomCanLeave();
    return CurrentScreen !== "Cell" && Player.CanWalk();
}

function targetsOther(target: string): boolean {
    if (/^\d+$/.test(target)) return Number(target) !== Player.MemberNumber;
    const character = findRoomCharacter(target);
    return !!character && !character.IsPlayer();
}

function registerCommandGuard(): void {
    hook("CommandExecute", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const worn = playerLockGroups().map((group) => getPadlockSettings(Player, group));
        const enabled = !!modStorage.padlock.enabled;
        const command = blockedCommand(args[0], BLOCKED_CHEAT_COMMANDS, {
            padlockProtects: enabled && worn.some((settings) => settings?.preventCheatCommands),
            outfitLocked: outfitLockedFor(Player, Player),
            hidesInfo: worn.some((settings) => settings?.opaque || settings?.hideTimer),
            strict: modStorage.padlock.strict === true,
            wearsPadlock: playerLockGroups().length > 0,
            canLeave: playerCanLeave,
            targetsOther
        });
        if (!command) return next(args);
        announce(`cheat:${command}`, (times) => t("room.cheat", { name: nickname(Player), command }) + repeated(times));
        logPadlockEvent({ kind: "bypass_blocked", detail: command });
        penalizeCheatAttempt();
        ChatRoomSendLocal(t("anti_cheat.command_blocked", { command }), 10_000);
        return false;
    });
}

export function registerAntiCheat(): void {
    installTrustedClickTracker();
    for (const fn of ["ChatRoomSafewordRevert", "ChatRoomSafewordRelease"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => safewordAction.run(() => next(args)));
    }
    registerRemovalGuards();
    registerWearGuards();
    registerExitGuards();
    registerUpdateGuards();
    registerCommandGuard();
    registerSenseGuards();
    registerOwnerGuards();
    guardSocket();
    watchConsoleTampering();
}
