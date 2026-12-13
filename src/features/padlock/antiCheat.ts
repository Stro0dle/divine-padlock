/** Hooks act only in external contexts and on padlocks the current player has no key to. */
import { BLOCKED_CHEAT_COMMANDS, MOD_KEY, STRICT_MARK_KEY, WARDROBE_GUARD_IGNORED_GROUPS } from "@/config";
import { guardAccountUpdate } from "@/core/accountGuard";
import { remoteControlState } from "@/features/remoteControl/state";
import { keepSavedValue, lastSavedValue, modStorage, storageOf } from "@/storage";
import { createScopeFlag, hook, hookOptional, HookPriority } from "@/utils/hooks";
import { pulse } from "@/utils/pulse";
import { scheduleRestore } from "./enforcement";
import { announce, repeated } from "./announce";
import { logPadlockEvent } from "./eventLog";
import { penalizeCheatAttempt } from "./penalty";
import { markPermanentStrict } from "./strictMark";
import { hadRecentTrustedClick, installTrustedClickTracker, isExternalContext, notifyBypassAttempt, restoreCooldown, safewordAction } from "./guards";
import { getPadlockSettings, hasKeyToPadlock, outfitLockedFor, playerCheatsBlocked, playerLockGroups } from "./registry";
import { breakRefusal } from "./collarLock";
import { toasts } from "@/sdk/ui/toasts";
import { blockedCommand } from "@/core/commands";
import { t } from "@/i18n";
import { findCharacter, findRoomCharacter, nickname } from "@/sdk/characters";

type Group = AssetGroupItemName;
type BundleEntry = { Group?: string; Name?: string; Property?: ItemPropertiesMinimized };

function protectedGroups(target: Character): Group[] {
    const storage = storageOf(target);
    if (!storage?.padlock.enabled) return [];
    if (target.IsPlayer() && restoreCooldown.active) return [];
    return Object.keys(storage.padlock.locks ?? {}) as Group[];
}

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

/** `penalize`: false for guards that only guess from a recent click. */
function block(label: string, target: Character, penalize = true): void {
    notifyBypassAttempt(label, target);
    if (!target.IsPlayer()) return;
    scheduleRestore();
    if (penalize) penalizeCheatAttempt(label);
}

/** Since R134 the packet identifies its target by CharacterID. */
function characterFromUpdatePacket(payload: Record<string, unknown>): Character | null {
    if (typeof payload.ID !== "string" || payload.ID === "") return null;
    if (payload.ID === Player.CharacterID) return Player;
    return ChatRoomCharacter?.find((c) => c.CharacterID === payload.ID) ?? null;
}

const ownerRuleMessage = createScopeFlag();

function consoleCheat(command: string): void {
    announce(`cheat:${command}`, (times) => t("room.cheat", { name: nickname(Player), command }) + repeated(times));
    logPadlockEvent({ kind: "bypass_blocked", detail: command });
    penalizeCheatAttempt(command);
    ChatRoomSendLocal(t("anti_cheat.command_blocked", { command }), 10_000);
}

function refuseForPadlock(): void {
    toasts.error({ message: t("anti_cheat.padlock_keeps"), duration: 5000 });
}

function removesOwnerCollar(target: Character, items: (Item | string | undefined)[]): boolean {
    if (!target.IsPlayer() || ownerRuleMessage.active || !Player.IsOwned() || !playerCheatsBlocked()) return false;
    return items.some((entry) => {
        const item = typeof entry === "string" ? InventoryGet(target, entry as AssetGroupName) : entry;
        return !!item?.Asset?.OwnerOnly;
    });
}

function registerUnlockAndRemoveGuards(): void {
    hook("InventoryUnlock", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, itemOrGroup] = args;
        const group = typeof itemOrGroup === "string" ? itemOrGroup : itemOrGroup?.Asset?.Group?.Name;
        if (isExternalContext() && isGroupProtected(group, target)) return block("unlock button", target);
        return next(args);
    });

    // Cheat-mod release buttons (BCC, UltraBC).
    for (const fn of ["CharacterRelease", "CharacterReleaseTotal", "CharacterReleaseFromLock", "CharacterReleaseNoLock"]) {
        hookOptional(fn, HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
            const target = args[0] as Character | undefined;
            if (target && ServerPlayerIsInChatRoom() && isExternalContext() && hasProtectedPadlock(target)) {
                return block("release button", target);
            }
            return next(args);
        });
    }

    // Since R134 every removal path ends in InventoryRemoveItems.
    const removalHook = (args: any[], next: (args: any[]) => any) => {
        const target = args[0] as Character | undefined;
        const items = Array.isArray(args[1]) ? args[1] : [args[1]];
        const groups = items.map((entry: Item | string) => (typeof entry === "string" ? entry : entry?.Asset?.Group?.Name));
        if (target && isExternalContext() && removesOwnerCollar(target, items)) {
            consoleCheat("SlaveCollar");
            return [];
        }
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

    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, unknown];
        if (command === "AccountUpdate") guardAccount(data);
        else if (command === "AccountDifficulty" && lowersDifficulty(data)) return restoreDifficulty();
        else if (command === "ChatRoomChat" && fakeCollarRelease(data)) return;
        else if (isExternalContext() && blockedPacket(command, data, "direct")) return;
        return next(args);
    });

    // Runs last: what reaches the socket from here was checked above.
    hook("ServerSend", APPROVE_PRIORITY, (args, next) => {
        const [command, data] = args as [unknown, unknown];
        if (typeof command === "string" && typeof data === "object" && data !== null) approved.set(data, command);
        return next(args);
    });
}

const APPROVE_PRIORITY = -100 as HookPriority;
const SOCKET_GUARDED = new Set(["AccountUpdate", "AccountOwnership", "ChatRoomCharacterUpdate", "ChatRoomCharacterItemUpdate"]);
const SOCKET_MARK = Symbol("divinePadlockSocket");
/** Payloads that went through ServerSend, with their message. */
const approved = new WeakMap<object, string>();

/** Keeps the save and the strict mark; an edited save is a cheat when something is at stake. */
function guardAccount(data: unknown): void {
    const { saveEdited, markDropped } = guardAccountUpdate(data, {
        key: MOD_KEY,
        saved: lastSavedValue(),
        markKey: STRICT_MARK_KEY,
        permanent: modStorage.padlock.strictPermanent === true
    });
    if (markDropped) markPermanentStrict();
    if (!saveEdited) return;
    keepSavedValue();
    if (playerLockGroups().length > 0 || modStorage.padlock.strict === true) block("save edit", Player);
}

/** Packets that take a protected padlock off. */
function blockedPacket(command: string, data: unknown, via: string): boolean {
    if (typeof data !== "object" || data === null) return false;
    const payload = data as Record<string, unknown>;
    if (command === "ChatRoomCharacterItemUpdate") {
        const targetNumber = typeof payload.Target === "number" ? payload.Target : undefined;
        const target = targetNumber === Player.MemberNumber ? Player : targetNumber !== undefined ? findCharacter(targetNumber) : null;
        const group = payload.Group as Group | undefined;
        if (target && isGroupProtected(group, target)) {
            const settings = getPadlockSettings(target, group!);
            const property = payload.Property as ItemPropertiesMinimized | undefined;
            if (!settings || payload.Name !== settings.item.name || !property?.LockedBy) {
                block(`${via} item packet bypass`, target);
                return true;
            }
        }
    } else if (command === "ChatRoomCharacterUpdate" && Array.isArray(payload.Appearance)) {
        const target = characterFromUpdatePacket(payload);
        if (target && hasProtectedPadlock(target) && stripsProtectedLockInBundle(target, payload.Appearance as BundleEntry[])) {
            block(`${via} character packet bypass`, target);
            return true;
        }
    }
    return false;
}

type Socket = { emit: ((...args: unknown[]) => unknown) & { [SOCKET_MARK]?: true } };

let emitting = false;

function guardEmit(holder: Socket | null | undefined): void {
    if (!holder || typeof holder.emit !== "function" || holder.emit[SOCKET_MARK]) return;
    const emit = holder.emit;
    const guarded = function (this: unknown, message: unknown, ...args: unknown[]) {
        if (emitting) return emit.call(this, message, ...args);
        const data = args[0];
        if (message === "AccountDifficulty" && lowersDifficulty(data)) {
            restoreDifficulty();
            return this;
        }
        if (typeof message === "string" && SOCKET_GUARDED.has(message) &&
            typeof data === "object" && data !== null && approved.get(data) !== message) {
            if (message === "AccountUpdate") guardAccount(data);
            else if (message === "AccountOwnership") {
                if ((data as { Action?: unknown }).Action === "Break" && breakRefusal()) return this;
            } else if (blockedPacket(message, data, "socket")) return this;
        }
        emitting = true;
        try {
            return emit.call(this, message, ...args);
        } finally {
            emitting = false;
        }
    } as Socket["emit"];
    guarded[SOCKET_MARK] = true;
    holder.emit = guarded;
}

function guardSocket(): void {
    const socket = (globalThis as { ServerSocket?: Socket | null }).ServerSocket;
    if (!socket) return;
    guardEmit(socket);
    const shared = Object.getPrototypeOf(socket) as Socket | null;
    if (shared && Object.prototype.hasOwnProperty.call(shared, "emit")) guardEmit(shared);
}

type Difficulty = { Level: DifficultyLevel; LastChange?: number };
let keptDifficulty: Difficulty | null = null;

function lowersDifficulty(level: unknown): boolean {
    return typeof level === "number" && !!keptDifficulty && level < keptDifficulty.Level && playerCheatsBlocked();
}

function restoreDifficulty(): void {
    if (keptDifficulty) Player.Difficulty = { ...keptDifficulty };
}

function keepDifficulty(): void {
    if (keptDifficulty && Player.GetDifficulty() < keptDifficulty.Level && playerCheatsBlocked()) {
        restoreDifficulty();
        consoleCheat("Player.Difficulty");
        return;
    }
    const current = Player.Difficulty;
    keptDifficulty = typeof current?.Level === "number" ? { Level: current.Level, LastChange: current.LastChange } : null;
}

function fakeCollarRelease(data: unknown): boolean {
    return (data as { Content?: unknown } | null)?.Content === "PlayerOwnerCollarRelease" && !ownerRuleMessage.active && playerCheatsBlocked();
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

/** The save edited in memory waits for the next sync: put back at once. */
function watchConsoleTampering(): void {
    keepDifficulty();
    pulse(() => {
        guardSocket();
        keepSavedValue();
        keepDifficulty();
    }, 1_000);
}

function playerCanLeave(): boolean {
    if (CurrentScreen === "ChatRoom" && ServerPlayerIsInChatRoom()) return ChatRoomCanLeave();
    return CurrentScreen !== "Cell" && Player.CanWalk();
}

/** A tie with the player counts as self. */
function targetsOther(target: string): boolean {
    // A member number may name someone outside the room (/rdress, /strict).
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
            // Nothing is blocked while no padlock is worn, even in strict mode.
            wearsPadlock: playerLockGroups().length > 0,
            canLeave: playerCanLeave,
            targetsOther
        });
        if (!command) return next(args);
        announce(`cheat:${command}`, (times) => t("room.cheat", { name: nickname(Player), command }) + repeated(times));
        logPadlockEvent({ kind: "bypass_blocked", detail: command });
        penalizeCheatAttempt(command);
        ChatRoomSendLocal(t("anti_cheat.command_blocked", { command }), 10_000);
        return false;
    });
}

const GAG_GROUPS: readonly Group[] = ["ItemMouth", "ItemMouth2", "ItemMouth3", "ItemHead", "ItemHood", "ItemNeck", "ItemDevices"];
const DEAF_EFFECTS: readonly EffectName[] = ["DeafLight", "DeafNormal", "DeafHeavy", "DeafTotal"];

/** Our padlocks on the player that she holds no key to. */
function keylessPlayerGroups(): Group[] {
    return protectedGroups(Player).filter((group) => !hasKeyToPadlock(group, Player, Player));
}

/** Gagged by an item under one of our padlocks, with no key. */
export function gaggedUnderPadlock(): boolean {
    if (SpeechTransformGagGarbleIntensity(Player) <= 0) return false;
    const groups = keylessPlayerGroups().filter((group) => GAG_GROUPS.includes(group));
    return groups.length > 0 && SpeechGetGagLevel(Player, groups) > 0;
}

/** Anti garble refused in the wearer's settings. */
export function gagIsLocked(): boolean {
    return modStorage.padlock.antiGarbleOff === true && gaggedUnderPadlock();
}

/** Deafened by an item under one of our padlocks, with no key. */
export function deafenedUnderPadlock(): boolean {
    if (Player.GetDeafLevel() <= 0) return false;
    return keylessPlayerGroups().some((group) => {
        const item = InventoryGet(Player, group);
        return !!item && (!!item.Craft?.Effects?.Deaf || DEAF_EFFECTS.some((effect) => InventoryItemHasEffect(item, effect)));
    });
}

/** Anti deafen refused. */
export function deafIsLocked(): boolean {
    return modStorage.padlock.antiDeafOff === true && deafenedUnderPadlock();
}

interface ImmersionCheckbox { label: string; check: () => boolean; disabled?: (disableButtons: boolean) => boolean }
declare const PreferenceSubscreenImmersionCheckboxes: ImmersionCheckbox[] | undefined;

/** BC's "Show ungarbled contents" box: off and greyed while deafened under a d-lock. */
function lockUngarbledSetting(): void {
    if (typeof PreferenceSubscreenImmersionCheckboxes === "undefined") return;
    const entry = PreferenceSubscreenImmersionCheckboxes?.find((box) => box.label === "ShowUngarbledMessages");
    if (!entry) return;
    let { check, disabled } = entry;
    // WCE sets its own `disabled` later: kept behind ours.
    Object.defineProperties(entry, {
        check: {
            configurable: true,
            get: () => () => !deafIsLocked() && check(),
            set: (fn: ImmersionCheckbox["check"]) => { check = fn; }
        },
        disabled: {
            configurable: true,
            get: () => (disableButtons: boolean) => deafIsLocked() || (disabled ? disabled(disableButtons) : disableButtons),
            set: (fn: ImmersionCheckbox["disabled"]) => { disabled = fn; }
        }
    });
}

/** Anti garble / anti deafen: drops the original text. */
function registerSenseGuards(): void {
    lockUngarbledSetting();
    // Gagged: no `Original` sent.
    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, { Type?: string; Dictionary?: unknown[] } | undefined];
        if (command !== "ChatRoomChat" || (data?.Type !== "Chat" && data?.Type !== "Whisper") || !Array.isArray(data.Dictionary)) {
            return next(args);
        }
        if (!gagIsLocked()) return next(args);
        const dictionary = data.Dictionary.map((entry) => {
            if (typeof entry !== "object" || entry === null || !("Original" in entry)) return entry;
            const { Original: _original, ...rest } = entry as Record<string, unknown>;
            return rest;
        });
        (args as unknown[])[1] = { ...data, Dictionary: dictionary };
        return next(args);
    });

    // Deafened: no `OriginalMsg` shown. Runs before BC's display (500).
    ChatRoomRegisterMessageHandler({
        Description: "Divine Padlock: no anti deafen",
        Priority: 450,
        Callback: (data, _sender, _msg, metadata) => {
            if (metadata?.OriginalMsg && (data.Type === "Chat" || data.Type === "Whisper") &&
                deafIsLocked()) {
                delete metadata.OriginalMsg;
            }
            return false;
        }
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
    registerSenseGuards();
    registerOwnerGuards();
    guardSocket();
    watchConsoleTampering();
}
