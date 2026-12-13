/** Own data: compressed in `Player.ExtensionSettings[MOD_KEY]`. Others: public snapshot on `Character.UltimatePadlock`. */
import { MOD_KEY, MOD_VERSION, STRICT_MARK_KEY } from "@/config";
import { sanitizeAttemptState } from "@/core/combination";
import { sanitizeEventLog } from "@/core/eventLog";
import { pruneLedger, sanitizeLedger } from "@/core/ledger";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { assignStrictState, sanitizeStrictState } from "@/core/strict";
import { sanitizeRemoteLock } from "@/core/remoteLock";
import { sanitizeCollarLock } from "@/core/collarLock";
import { sanitizeSettingsLock } from "@/core/ownerSettings";
import { sanitizeMemberNumbers } from "@/core/updates";
import { createDefaultStorage, type ModStorage } from "@/core/types";
import { isPutRole } from "@/core/roles";
import { BLOCK_FLAGS, sanitizeBlockedBy } from "@/core/antiDeaf";
import { debounce, hook, HookPriority } from "@/utils/hooks";
import { logger } from "@/sdk/log";
import { onPacket, sendPacket } from "@/sdk/messaging";

const SYNC_PACKET = "syncStorage";

export let modStorage: ModStorage = createDefaultStorage(MOD_VERSION);

type RemoteStorageListener = (sender: Character) => void;
const remoteStorageListeners: RemoteStorageListener[] = [];

export function onRemoteStorage(listener: RemoteStorageListener): void {
    remoteStorageListeners.push(listener);
}

/** Own storage for the player, received snapshot for others. */
export function storageOf(target: Character | null | undefined): ModStorage | null {
    if (!target) return null;
    return target.IsPlayer() ? modStorage : target.UltimatePadlock ?? null;
}

let unreadableSave = false;
/** The save as the mod last read or wrote it. */
let savedValue: string | null = null;

export function lastSavedValue(): string | null {
    return savedValue;
}

/** Puts back a save changed in memory by something else. Returns true if it had changed. */
export function keepSavedValue(): boolean {
    const settings = Player.ExtensionSettings as Record<string, unknown> | undefined;
    if (savedValue === null || !settings || settings[MOD_KEY] === savedValue) return false;
    settings[MOD_KEY] = savedValue;
    return true;
}

/** The save could not be read at load: everything was reset. */
export function saveWasUnreadable(): boolean {
    return unreadableSave;
}

function readSavedStorage(): ModStorage | null {
    const raw = (Player.ExtensionSettings as Record<string, unknown> | undefined)?.[MOD_KEY];
    if (typeof raw !== "string") return null;
    let parsed: unknown = null;
    try {
        const json = LZString.decompressFromBase64(raw);
        parsed = json ? JSON.parse(json) : null;
    } catch (error) {
        logger.error("Failed to read saved storage:", error);
    }
    if (typeof parsed === "object" && parsed !== null) {
        savedValue = raw;
        return parsed as ModStorage;
    }
    logger.error("Saved storage unreadable, starting fresh; a copy is kept in localStorage.");
    unreadableSave = true;
    try {
        localStorage.setItem(`${MOD_KEY}_unreadable_${Player.MemberNumber}`, raw);
    } catch {
        // Storage blocked or full.
    }
    return null;
}

/** Permanent strict mode survives a lost or unreadable save: the shared mark brings it back. */
function restorePermanentStrict(storage: ModStorage): void {
    const shared = Player.OnlineSharedSettings as unknown as Record<string, unknown> | undefined;
    if (shared?.[STRICT_MARK_KEY] !== "permanent" || storage.padlock.strictPermanent) return;
    storage.padlock.strict = true;
    storage.padlock.strictPermanent = true;
    storage.padlock.strictSince ??= Date.now();
    storage.padlock.enabled = true;
    delete storage.padlock.strictLockedBy;
    delete storage.padlock.strictLockedByName;
}

/** Repairs partial or old saves. */
function withDefaults(storage: ModStorage | null): ModStorage {
    const defaults = createDefaultStorage(MOD_VERSION);
    if (!storage) return defaults;
    for (const key of ["padlock", "remoteControl", "misc"] as const) {
        if (typeof storage[key] !== "object" || storage[key] === null) (storage as unknown as Record<string, object>)[key] = defaults[key];
    }
    if (typeof storage.version !== "string") storage.version = "";
    const counted = storage.misc.counted;
    if (typeof counted !== "object" || counted === null || Array.isArray(counted)) delete storage.misc.counted;
    const padlock = storage.padlock;
    padlock.attempts = sanitizeAttemptState(padlock.attempts);
    padlock.log = sanitizeEventLog(padlock.log);
    if (typeof padlock.lastSeen !== "number" || !Number.isFinite(padlock.lastSeen)) delete padlock.lastSeen;
    if (Array.isArray(padlock.outfit)) padlock.outfit = padlock.outfit.filter((bundle) => typeof bundle?.Group === "string" && typeof bundle.Name === "string");
    else delete padlock.outfit;
    storage.ledger = sanitizeLedger(storage.ledger);
    assignStrictState(padlock, sanitizeStrictState(padlock as Record<string, unknown>));
    const collarLock = sanitizeCollarLock(padlock as Record<string, unknown>);
    delete padlock.collarLockedTo;
    delete padlock.collarLockedToName;
    Object.assign(padlock, collarLock);
    const settingsLock = sanitizeSettingsLock(padlock as Record<string, unknown>);
    delete padlock.settingsLockedBy;
    delete padlock.settingsLockedByName;
    Object.assign(padlock, settingsLock);
    if (padlock.antiGarbleOff !== true) delete padlock.antiGarbleOff;
    if (padlock.antiDeafOff !== true) delete padlock.antiDeafOff;
    if (!isPutRole(padlock.antiDeafRole)) delete padlock.antiDeafRole;
    if (!isPutRole(padlock.antiGarbleRole)) delete padlock.antiGarbleRole;
    if (padlock.bcxOff !== true) delete padlock.bcxOff;
    if (!isPutRole(padlock.bcxRole)) delete padlock.bcxRole;
    const blockedBy = sanitizeBlockedBy(padlock.blockedBy, (kind) => padlock[BLOCK_FLAGS[kind]] === true);
    if (blockedBy) padlock.blockedBy = blockedBy;
    else delete padlock.blockedBy;
    const subs = sanitizeMemberNumbers(padlock.collarLockedSubs);
    if (subs.length > 0) padlock.collarLockedSubs = subs;
    else delete padlock.collarLockedSubs;
    const remoteLock = sanitizeRemoteLock(storage.remoteControl as Record<string, unknown>);
    delete storage.remoteControl.lockedBy;
    delete storage.remoteControl.lockedByName;
    Object.assign(storage.remoteControl, remoteLock);
    // Even an edited save cannot switch protection off while padlocked or in strict mode.
    if (Object.keys(padlock.locks ?? {}).length > 0) padlock.enabled = true;
    if (padlock.strict === true) padlock.enabled = true;
    return storage;
}

/** Skips re-broadcasting an unchanged snapshot. */
let lastBroadcast: string | null = null;

function sendSnapshot(target?: number): void {
    if (!ServerPlayerIsInChatRoom()) return;
    const storage = buildPublicSnapshot(modStorage, MOD_VERSION);
    if (target === undefined) {
        const json = JSON.stringify(storage);
        if (json === lastBroadcast) return;
        lastBroadcast = json;
    }
    sendPacket(SYNC_PACKET, { storage }, target);
}

const broadcast = debounce(() => sendSnapshot(), 250);

/** Skips re-saving identical data. */
let lastWritten: string | null = null;

function writeStorage(): void {
    const json = JSON.stringify(modStorage);
    if (json === lastWritten) return;
    lastWritten = json;
    savedValue = LZString.compressToBase64(json);
    (Player.ExtensionSettings as Record<string, unknown>)[MOD_KEY] = savedValue;
    ServerPlayerExtensionSettingsSync(MOD_KEY as keyof ExtensionSettings);
}

let saveQueued = false;

export function saveStorage(): void {
    if (saveQueued) return;
    saveQueued = true;
    queueMicrotask(() => {
        saveQueued = false;
        writeStorage();
        broadcast.schedule();
    });
}

/** For data outside the snapshot (log, attempts, ledger): no broadcast, so keyholders never echo saves. */
const debouncedPersist = debounce(writeStorage, 1000);
export function schedulePersist(delayMs?: number): void {
    debouncedPersist.schedule(delayMs);
}

const debouncedSave = debounce(saveStorage, 800);
export function scheduleSave(delayMs?: number): void {
    debouncedSave.schedule(delayMs);
}

export function loadStorage(): void {
    const saved = readSavedStorage();
    modStorage = withDefaults(saved);
    if (!saved) restorePermanentStrict(modStorage);
    // Drop ledger entries that expired while offline.
    modStorage.ledger = pruneLedger(modStorage.ledger ?? {}, undefined, Date.now());

    onPacket<{ storage?: unknown }>(SYNC_PACKET, null, (data, sender) => {
        const storage = sanitizeRemoteStorage(data?.storage);
        if (!storage || !sender || sender.IsPlayer()) return;
        // First contact: reply with our snapshot.
        if (!sender.UltimatePadlock) sendSnapshot(sender.MemberNumber);
        sender.UltimatePadlock = storage;
        for (const listener of remoteStorageListeners) listener(sender);
    });

    // ChatRoomSync is async since BC R134: broadcast once the room is loaded.
    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        // New room: resend even if unchanged.
        lastBroadcast = null;
        void Promise.resolve(result).then(() => broadcast.schedule(0), () => undefined);
        return result;
    });

    sendSnapshot();
}
