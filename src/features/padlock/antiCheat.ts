import { BLOCKED_CHEAT_COMMANDS, SAVE_BACKUP_KEY, SAVE_KEY, STRICT_MARK_KEY, WARDROBE_GUARD_IGNORED_GROUPS } from "@/config";
import { guardAccountUpdate } from "@/core/accountGuard";
import { remoteControlState } from "@/features/remoteControl/state";
import { keepSavedValue, lastBackupValue, lastSavedValue, modStorage, repairSave, saveWasEdited, storageOf } from "@/storage";
import { createScopeFlag, hook, hookOptional, HookPriority } from "@/utils/hooks";
import { pulse } from "@/utils/pulse";
import { scheduleRestore } from "./enforcement";
import { announce, repeated } from "./announce";
import { logPadlockEvent } from "./eventLog";
import { penalizeCheatAttempt } from "./penalty";
import { markPermanentStrict } from "./strictMark";
import { hadRecentTrustedClick, installTrustedClickTracker, isExternalContext, notifyBypassAttempt, safewordAction } from "./guards";
import { getPadlockSettings, hasKeyToPadlock, outfitLockedFor, playerCheatsBlocked, playerLockGroups } from "./registry";
import { breakRefusal } from "./collarLock";
import { toasts } from "@/sdk/ui/toasts";
import { trackServerEvents } from "@/sdk/serverEvents";
import { blockedCommand } from "@/core/commands";
import { t } from "@/i18n";
import { findCharacter, findRoomCharacter, nickname } from "@/sdk/characters";

type Group = AssetGroupItemName;
type BundleEntry = { Group?: string; Name?: string; Property?: ItemPropertiesMinimized };

function protectedGroups(target: Character): Group[] {
    const storage = storageOf(target);
    if (!storage?.padlock.enabled) return [];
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

function block(label: string, target: Character, penalize = true): void {
    notifyBypassAttempt(label, target);
    if (!target.IsPlayer()) return;
    scheduleRestore();
    if (penalize) penalizeCheatAttempt(label);
}

function characterFromUpdatePacket(payload: Record<string, unknown>): Character | null {
    if (typeof payload.ID !== "string" || payload.ID === "") return null;
    if (payload.ID === Player.CharacterID) return Player;
    return ChatRoomCharacter?.find((c) => c.CharacterID === payload.ID) ?? null;
}

const ownerRuleMessage = createScopeFlag();
const bcExit = createScopeFlag();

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

const addsToEmptyItemSlot = (group: string) => group.startsWith("Item") && !InventoryGet(Player, group as AssetGroupName);

function registerUnlockAndRemoveGuards(): void {
    hook("InventoryUnlock", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [target, itemOrGroup] = args;
        const group = typeof itemOrGroup === "string" ? itemOrGroup : itemOrGroup?.Asset?.Group?.Name;
        if (isExternalContext() && isGroupProtected(group, target)) return block("unlock button", target);
        return next(args);
    });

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
                !WARDROBE_GUARD_IGNORED_GROUPS.includes(group) && !addsToEmptyItemSlot(group) &&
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
        if (command === "AccountUpdate") guardAccount(data, false);
        else if (command === "AccountDifficulty" && lowersDifficulty(data)) return restoreDifficulty();
        else if (command === "ChatRoomChat" && fakeCollarRelease(data)) return;
        else if (isExternalContext() && blockedPacket(command, data, "direct")) return;
        return next(args);
    });

    hook("ServerSend", APPROVE_PRIORITY, (args, next) => {
        const [command, data] = args as [unknown, unknown];
        if (typeof command === "string" && SOCKET_GUARDED.has(command) && typeof data === "object" && data !== null) {
            approved.set(data, { command, json: JSON.stringify(data) });
        }
        return next(args);
    });
}

const APPROVE_PRIORITY = -100 as HookPriority;
const SOCKET_GUARDED = new Set(["AccountUpdate", "AccountOwnership", "ChatRoomCharacterUpdate", "ChatRoomCharacterItemUpdate"]);
const SOCKET_MARK = Symbol("divinePadlockSocket");
const approved = new WeakMap<object, { command: string; json: string }>();
const cleared = new Map<string, number>();

function approvedAs(message: string, data: object): boolean {
    const approval = approved.get(data);
    if (!approval) return false;
    approved.delete(data);
    if (approval.command !== message || JSON.stringify(data) !== approval.json) return false;
    const frame = JSON.stringify([message, data]);
    if (cleared.size > 50) cleared.clear();
    cleared.set(frame, (cleared.get(frame) ?? 0) + 1);
    return true;
}

function takeClearance(frame: string): boolean {
    const count = cleared.get(frame);
    if (!count) return false;
    if (count > 1) cleared.set(frame, count - 1);
    else cleared.delete(frame);
    return true;
}

function forgedPadlockGroups(bundle: readonly BundleEntry[]): Group[] {
    return protectedGroups(Player).filter((group) => {
        const settings = getPadlockSettings(Player, group);
        const worn = InventoryGet(Player, group);
        if (!settings || !isGroupProtected(group, Player) || worn?.Asset?.Name !== settings.item.name || !worn.Property?.LockedBy) return false;
        const entry = bundle.find((e) => e?.Group === group);
        return !entry || entry.Name !== settings.item.name || !entry.Property?.LockedBy;
    });
}

function keepPadlocksInAccount(data: unknown): boolean {
    const payload = data as { Appearance?: unknown } | null;
    if (typeof payload !== "object" || payload === null || !Array.isArray(payload.Appearance)) return false;
    const bundle = payload.Appearance as BundleEntry[];
    const groups = forgedPadlockGroups(bundle);
    if (groups.length === 0) return false;
    const worn = ServerAppearanceBundle(Player.Appearance.filter((item) => groups.includes(item.Asset.Group.Name as Group)));
    payload.Appearance = [...bundle.filter((entry) => !groups.includes(entry?.Group as Group)), ...worn];
    return true;
}

function guardAccount(data: unknown, direct: boolean): void {
    if (keepPadlocksInAccount(data) && direct) block("account appearance bypass", Player);
    const { saveEdited, backupDropped, markDropped } = guardAccountUpdate(data, {
        key: SAVE_KEY,
        saved: lastSavedValue(),
        backupKey: SAVE_BACKUP_KEY,
        backup: lastBackupValue(),
        markKey: STRICT_MARK_KEY,
        permanent: modStorage.padlock.strictPermanent === true
    });
    if (markDropped) markPermanentStrict();
    if (backupDropped && !saveEdited) keepSavedValue();
    if (!saveEdited) return;
    keepSavedValue();
    if (playerLockGroups().length > 0 || modStorage.padlock.strict === true) block("save edit", Player);
}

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

type Guarded<T> = T & { [SOCKET_MARK]?: true };
type Socket = { emit: Guarded<(...args: unknown[]) => unknown>; packet?: Guarded<(packet: unknown) => unknown> };

let emitting = false;

function refusesOutgoing(message: unknown, data: unknown): boolean {
    if (message === "AccountDifficulty" && lowersDifficulty(data)) {
        restoreDifficulty();
        return true;
    }
    if (typeof message !== "string" || !SOCKET_GUARDED.has(message) || typeof data !== "object" || data === null) return false;
    if (message === "AccountUpdate") guardAccount(data, true);
    if (approvedAs(message, data) || message === "AccountUpdate") return false;
    if (message === "AccountOwnership") return (data as { Action?: unknown }).Action === "Break" && !!breakRefusal();
    return blockedPacket(message, data, "socket");
}

function sending<T>(send: () => T): T {
    const was = emitting;
    emitting = true;
    try {
        return send();
    } finally {
        emitting = was;
    }
}

function guardEmit(holder: Socket | null | undefined): void {
    if (!holder || typeof holder.emit !== "function" || holder.emit[SOCKET_MARK]) return;
    const emit = holder.emit;
    const guarded: Socket["emit"] = function (this: unknown, message: unknown, ...args: unknown[]) {
        if (emitting) return emit.call(this, message, ...args);
        if (refusesOutgoing(message, args[0])) return this;
        return sending(() => emit.call(this, message, ...args));
    };
    guarded[SOCKET_MARK] = true;
    holder.emit = guarded;
}

const EVENT_PACKET = 2;

function guardPacket(holder: Socket | null | undefined): void {
    const packet = holder?.packet;
    if (!holder || typeof packet !== "function" || packet[SOCKET_MARK]) return;
    const guarded: NonNullable<Socket["packet"]> = function (this: unknown, sent: unknown) {
        const event = sent as { type?: unknown; data?: unknown } | null;
        if (!emitting && event?.type === EVENT_PACKET && Array.isArray(event.data) && refusesOutgoing(event.data[0], event.data[1])) return undefined;
        return sending(() => packet.call(this, sent));
    };
    guarded[SOCKET_MARK] = true;
    holder.packet = guarded;
}

const WIRE_EVENT = /^(4([25])(?:\d+-)?(?:\/[^,]*,)?\d*)([\s\S]*)$/;

function checkedWire(text: string): string | null {
    const match = WIRE_EVENT.exec(text);
    if (!match) return text;
    let event: unknown;
    try {
        event = JSON.parse(match[3]!);
    } catch {
        return text;
    }
    if (!Array.isArray(event) || typeof event[0] !== "string") return text;
    if (match[2] === "5" && (SOCKET_GUARDED.has(event[0]) || event[0] === "AccountDifficulty")) return null;
    const before = JSON.stringify(event);
    if (takeClearance(before)) return text;
    if (refusesOutgoing(event[0], event[1])) return null;
    const after = JSON.stringify(event);
    return after === before ? text : match[1] + after;
}

function guardWebSocket(): void {
    const proto = (globalThis as { WebSocket?: { prototype: { send: Guarded<(data: unknown) => void> } } }).WebSocket?.prototype;
    if (!proto || typeof proto.send !== "function" || proto.send[SOCKET_MARK]) return;
    const send = proto.send;
    const guarded: typeof proto.send = function (this: unknown, data: unknown) {
        if (typeof data !== "string") return send.call(this, data);
        const checked = checkedWire(data);
        if (checked !== null) send.call(this, checked);
    };
    guarded[SOCKET_MARK] = true;
    proto.send = guarded;
}

function guardSocket(): void {
    guardWebSocket();
    trackServerEvents();
    const socket = (globalThis as { ServerSocket?: Socket | null }).ServerSocket;
    if (!socket) return;
    guardEmit(socket);
    guardPacket(socket);
    const shared = Object.getPrototypeOf(socket) as Socket | null;
    if (shared && Object.prototype.hasOwnProperty.call(shared, "emit")) guardEmit(shared);
    if (shared && Object.prototype.hasOwnProperty.call(shared, "packet")) guardPacket(shared);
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
        penalizeCheatAttempt(command);
        ChatRoomSendLocal(t("anti_cheat.command_blocked", { command }), 10_000);
        return false;
    });
}

const GAG_GROUPS: readonly Group[] = ["ItemMouth", "ItemMouth2", "ItemMouth3", "ItemHead", "ItemHood", "ItemNeck", "ItemDevices"];
const DEAF_EFFECTS: readonly EffectName[] = ["DeafLight", "DeafNormal", "DeafHeavy", "DeafTotal"];

function keylessPlayerGroups(): Group[] {
    return protectedGroups(Player).filter((group) => !hasKeyToPadlock(group, Player, Player));
}

export function gaggedUnderPadlock(): boolean {
    if (SpeechTransformGagGarbleIntensity(Player) <= 0) return false;
    const groups = keylessPlayerGroups().filter((group) => GAG_GROUPS.includes(group));
    return groups.length > 0 && SpeechGetGagLevel(Player, groups) > 0;
}

export function gagIsLocked(): boolean {
    return modStorage.padlock.antiGarbleOff === true && gaggedUnderPadlock();
}

export function deafenedUnderPadlock(): boolean {
    if (Player.GetDeafLevel() <= 0) return false;
    return keylessPlayerGroups().some((group) => {
        const item = InventoryGet(Player, group);
        return !!item && (!!item.Craft?.Effects?.Deaf || DEAF_EFFECTS.some((effect) => InventoryItemHasEffect(item, effect)));
    });
}

export function deafIsLocked(): boolean {
    return modStorage.padlock.antiDeafOff === true && deafenedUnderPadlock();
}

const deafOocIsLocked = () => modStorage.padlock.deafOocOff === true && deafIsLocked();

interface ImmersionCheckbox { label: string; check: () => boolean; disabled?: (disableButtons: boolean) => boolean }
declare const PreferenceSubscreenImmersionCheckboxes: ImmersionCheckbox[] | undefined;

function lockUngarbledSetting(): void {
    if (typeof PreferenceSubscreenImmersionCheckboxes === "undefined") return;
    const entry = PreferenceSubscreenImmersionCheckboxes?.find((box) => box.label === "ShowUngarbledMessages");
    if (!entry) return;
    let { check, disabled } = entry;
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

function registerSenseGuards(): void {
    lockUngarbledSetting();
    // MPA removes "deafen" from the effects at priority 10 and garbles with the original ignoreOOC.
    hookOptional("SpeechTransformProcess", HookPriority.TOP, (args, next) => {
        const effects = args[2] as readonly string[] | undefined;
        if (Array.isArray(effects) && effects.includes("deafen") && deafOocIsLocked()) (args as unknown[])[3] = true;
        return next(args);
    });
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
