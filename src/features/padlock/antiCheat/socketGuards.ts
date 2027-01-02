import { SAVE_BACKUP_KEY, SAVE_KEY, STRICT_MARK_KEY } from "@/config";
import { guardAccountUpdate } from "@/core/accountGuard";
import { remoteControlState } from "@/features/remoteControl/state";
import { keepSavedValue, lastBackupValue, lastSavedValue, modStorage } from "@/storage";
import { hook, HookPriority } from "@/sdk/hooks";
import { markPermanentStrict } from "../strict/strictMark";
import { isExternalContext } from "../guards";
import { getPadlockSettings, playerLockGroups } from "../registry";
import { breakRefusal } from "../strict/collarLock";
import { trackServerEvents } from "@/sdk/serverEvents";
import { findCharacter } from "@/sdk/characters";
import { Group, BundleEntry, protectedGroups, isGroupProtected, hasProtectedPadlock, stripsProtectedLockInAppearance, stripsProtectedLockInBundle, block, characterFromUpdatePacket, lowersDifficulty, restoreDifficulty, fakeCollarRelease } from "./protection";

export function registerUpdateGuards(): void {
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
        if (command === "AccountUpdate") guardAccount(data, "send");
        else if (command === "AccountDifficulty" && lowersDifficulty(data)) return restoreDifficulty();
        else if (command === "ChatRoomChat" && fakeCollarRelease(data)) return;
        else if (isExternalContext() && blockedPacket(command, data, "direct")) return;
        return next(args);
    });

    hook("ServerSend", APPROVE_PRIORITY, (args, next) => {
        const [command, data] = args as [unknown, unknown];
        if (typeof command === "string" && SOCKET_GUARDED.has(command) && typeof data === "object" && data !== null) {
            approve(command, data);
        }
        return next(args);
    });
}

const APPROVE_PRIORITY = -100 as HookPriority;
const SOCKET_GUARDED = new Set(["AccountUpdate", "AccountOwnership", "ChatRoomCharacterUpdate", "ChatRoomCharacterItemUpdate"]);
const SOCKET_MARK = Symbol("divinePadlockSocket");
export const approved = new WeakMap<object, { command: string; json: string }>();
export const cleared = new Map<string, number>();

function approve(command: string, data: object): void {
    approved.set(data, { command, json: JSON.stringify(data) });
}

function isApproved(message: string, data: object): boolean {
    const approval = approved.get(data);
    return approval?.command === message && JSON.stringify(data) === approval.json;
}

function approvedAs(message: string, data: object): boolean {
    const unchanged = isApproved(message, data);
    approved.delete(data);
    if (unchanged) clearFrame(message, data);
    return unchanged;
}

function clearFrame(message: string, data: object): void {
    const frame = JSON.stringify([message, data]);
    if (cleared.size > 50) cleared.clear();
    cleared.set(frame, (cleared.get(frame) ?? 0) + 1);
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

// BC holds packets back when many are sent, or while offline: a real save may leave after a newer one was made.
function refreshHeldAccount(data: object): void {
    guardAccount(data, "held");
    approve("AccountUpdate", data);
    clearFrame("AccountUpdate", data);
}

function guardAccount(data: unknown, via: "send" | "held" | "socket"): void {
    if (keepPadlocksInAccount(data) && via === "socket") block("account appearance bypass", Player);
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
    if (via === "held") return;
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
    if (message === "AccountUpdate") {
        if (isApproved(message, data)) refreshHeldAccount(data);
        else guardAccount(data, "socket");
        return false;
    }
    if (approvedAs(message, data)) return false;
    if (message === "AccountOwnership") return (data as { Action?: unknown }).Action === "Break" && !!breakRefusal();
    return blockedPacket(message, data, "socket");
}

export function sending<T>(send: () => T): T {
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

export function guardSocket(): void {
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
