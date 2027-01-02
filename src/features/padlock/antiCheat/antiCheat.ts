import { BLOCKED_CHEAT_COMMANDS } from "@/config";
import { modStorage, repairSave, saveWasEdited } from "@/storage";
import { hook, hookLoose, hookOptional, HookPriority } from "@/sdk/hooks";
import { pulse } from "@/sdk/pulse";
import { fromServer } from "@/sdk/serverEvents";
import { announce, repeated } from "../announce";
import { logPadlockEvent } from "../eventLog";
import { penalizeCheatAttempt } from "../enforcement/penalty";
import { hadRecentTrustedClick, installTrustedClickTracker, isExternalContext, safewordAction } from "../guards";
import { getPadlockSettings, outfitLockedFor, playerCheatsBlocked, playerLockGroups } from "../registry";
import { blockedCommand } from "@/core/commands";
import { t } from "@/i18n";
import { findRoomCharacter, nickname } from "@/sdk/characters";
import { isGroupProtected, hasProtectedPadlock, stripsProtectedLockInBundle, block, ownerRuleMessage, roomAction, bcExit, consoleCheat, refuseForPadlock, removesOwnerCollar, keepDifficulty } from "./protection";
import { explainBlock } from "./explainBlock";
import { forgetPausedSlots } from "../enforcement/slotLock";
import { registerUpdateGuards, guardSocket } from "./socketGuards";
import { isClothesGroup, registerSenseGuards } from "./senseGuards";
import { keepsClothes, refuse, registerRestraintRemovalGuards, removalBlockedBy, swapBlockedBy } from "./restraintRemoval";

function registerRemovalGuards(): void {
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
        const groupOf = (entry: Item | string) => (typeof entry === "string" ? entry : entry?.Asset?.Group?.Name);
        const unlocked = items.filter((entry) => !isGroupProtected(groupOf(entry), target));
        const reasonFor = (entry: Item | string) => removalBlockedBy(target, typeof entry === "string" ? InventoryGet(target, entry as AssetGroupName) : entry);
        const loose = unlocked.filter((entry) => !reasonFor(entry));
        const removable = keepsClothes(target) ? loose.filter((entry) => !isClothesGroup(groupOf(entry) ?? "")) : loose;
        if (removable.length === items.length) return next(args);
        block("remove item button", target, unlocked.length < items.length);
        const reason = unlocked.map(reasonFor).find(Boolean) ?? (removable.length < loose.length ? "cloth" : null);
        if (reason) explainBlock(reason);
        return removable.length ? next([target, removable, ...args.slice(2)]) : [];
    };
    if (!hookOptional("InventoryRemoveItems", HookPriority.OVERRIDE_BEHAVIOR, removalHook)) {
        hookLoose("InventoryRemove", HookPriority.OVERRIDE_BEHAVIOR, removalHook);
    }
}

function registerWearGuards(): void {
    hook("InventoryWear", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, assetName, group] = args;
        if (!target || !isExternalContext()) return next(args);
        if (isGroupProtected(group, target)) {
            block("replace locked item", target);
            return InventoryGet(target, group);
        }
        const reason = swapBlockedBy(target, group, assetName);
        if (reason) {
            refuse("replace restraint", target, reason);
            return InventoryGet(target, group);
        }
        if (isClothesGroup(group) && keepsClothes(target)) {
            refuse("external wardrobe button", Player, "cloth");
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
    hookLoose("DialogCanCallMaids", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => !strict() && next(args));
    hookLoose("DialogCallMaids", HookPriority.TOP, (args, next) => (strict() ? undefined : bcExit.run(() => next(args))));
    for (const fn of ["WheelFortuneIsolationCell", "ServerHandleLeashBeep", "ChatSearchResponse", "ChatRoomSync", "ChatRoomSyncRoomProperties"]) {
        hookLoose(fn, HookPriority.TOP, (args, next) => bcExit.run(() => next(args)));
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

function registerRoomActions(): void {
    hook("ChatRoomMessage", HookPriority.OBSERVE, (args, next) => {
        const data = args[0];
        const rule = data?.Type === "Hidden" && typeof data.Content === "string" && data.Content.startsWith("OwnerRule");
        const receive = () => (rule ? ownerRuleMessage.run(() => next(args)) : next(args));
        return data?.Sender !== Player.MemberNumber && fromServer(data) ? roomAction.run(receive) : receive();
    });
    hookLoose("ChatRoomGameResponse", HookPriority.OBSERVE, (args, next) => (fromServer(args[0]) ? roomAction.run(() => next(args)) : next(args)));
}

function registerOwnerGuards(): void {
    hook("LogAdd", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [name, group] = args;
        if (name === "ReleasedCollar" && group === "OwnerRule" && !ownerRuleMessage.active && Player.IsOwned() && playerCheatsBlocked()) {
            return consoleCheat("ReleasedCollar");
        }
        return next(args);
    });
    hookLoose("PreferenceSubscreenDifficultyConfirm", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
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
        hookLoose(fn, HookPriority.TOP, (args, next) => {
            forgetPausedSlots();
            return safewordAction.run(() => next(args));
        });
    }
    registerRemovalGuards();
    registerRestraintRemovalGuards();
    registerWearGuards();
    registerExitGuards();
    registerUpdateGuards();
    registerCommandGuard();
    registerSenseGuards();
    registerOwnerGuards();
    registerRoomActions();
    guardSocket();
    watchConsoleTampering();
}
