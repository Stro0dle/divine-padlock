/**
 * Persistent storage of the mod and its synchronisation with the room.
 *
 * - The player's own data is saved compressed under `Player.ExtensionSettings[MOD_KEY]`.
 * - A public, secret-free snapshot (see `core/snapshot.ts`) is broadcast to the room and
 *   stored by other players on `Character.UltimatePadlock`.
 */
import { MOD_KEY, MOD_VERSION } from "@/config";
import { sanitizeAttemptState } from "@/core/combination";
import { sanitizeEventLog } from "@/core/eventLog";
import { pruneLedger, sanitizeLedger } from "@/core/ledger";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { assignStrictState, sanitizeStrictState } from "@/core/strict";
import { createDefaultStorage, type ModStorage } from "@/core/types";
import { debounce, hook, HookPriority } from "@/utils/hooks";
import { logger } from "@/sdk/log";
import { onPacket, sendPacket } from "@/sdk/messaging";

const SYNC_PACKET = "syncStorage";

export let modStorage: ModStorage = createDefaultStorage(MOD_VERSION);

type RemoteStorageListener = (sender: Character) => void;
const remoteStorageListeners: RemoteStorageListener[] = [];

/** Called every time another player's storage is received. */
export function onRemoteStorage(listener: RemoteStorageListener): void {
    remoteStorageListeners.push(listener);
}

/** Storage of `target`: the player's own storage, or the snapshot received from them. */
export function storageOf(target: Character | null | undefined): ModStorage | null {
    if (!target) return null;
    return target.IsPlayer() ? modStorage : target.UltimatePadlock ?? null;
}

function readSavedStorage(): ModStorage | null {
    const raw = (Player.ExtensionSettings as Record<string, unknown> | undefined)?.[MOD_KEY];
    if (typeof raw !== "string") return null;
    try {
        const json = LZString.decompressFromBase64(raw);
        const parsed: unknown = json ? JSON.parse(json) : null;
        return typeof parsed === "object" && parsed !== null ? (parsed as ModStorage) : null;
    } catch (error) {
        logger.error("Failed to read saved storage, starting fresh:", error);
        return null;
    }
}

/** Ensures every section exists (protects against partially saved / older data). */
function withDefaults(storage: ModStorage | null): ModStorage {
    const defaults = createDefaultStorage(MOD_VERSION);
    if (!storage) return defaults;
    for (const key of ["padlock", "remoteControl", "misc"] as const) {
        if (typeof storage[key] !== "object" || storage[key] === null) (storage as unknown as Record<string, object>)[key] = defaults[key];
    }
    if (typeof storage.version !== "string") storage.version = "";
    const padlock = storage.padlock;
    padlock.attempts = sanitizeAttemptState(padlock.attempts);
    padlock.log = sanitizeEventLog(padlock.log);
    storage.ledger = sanitizeLedger(storage.ledger);
    assignStrictState(padlock, sanitizeStrictState(padlock as Record<string, unknown>));
    // Protection cannot be switched off while padlocks are worn, not even by editing the save.
    if (Object.keys(padlock.locks ?? {}).length > 0) padlock.enabled = true;
    // Nor in strict mode.
    if (padlock.strict === true) padlock.enabled = true;
    return storage;
}

/** Last snapshot broadcast to the current room: an unchanged one is not sent again. */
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

/** Room broadcasts are debounced so bursts of changes produce one packet. */
const broadcast = debounce(() => sendSnapshot(), 250);

/** Last save sent to the server: saving identical data again is skipped. */
let lastWritten: string | null = null;

function writeStorage(): void {
    const json = JSON.stringify(modStorage);
    if (json === lastWritten) return;
    lastWritten = json;
    (Player.ExtensionSettings as Record<string, unknown>)[MOD_KEY] = LZString.compressToBase64(json);
    ServerPlayerExtensionSettingsSync(MOD_KEY as keyof ExtensionSettings);
}

/** Persists the storage to the server and shares the public snapshot with the room. */
export function saveStorage(): void {
    writeStorage();
    broadcast.schedule();
}

/**
 * Debounced save of data that is not part of the room snapshot (event log, wrong attempts,
 * ledger): nothing is broadcast, so two keyholders never echo saves back and forth.
 */
const debouncedPersist = debounce(writeStorage, 1000);
export function schedulePersist(delayMs?: number): void {
    debouncedPersist.schedule(delayMs);
}

/** Debounced {@link saveStorage}. */
const debouncedSave = debounce(saveStorage, 800);
export function scheduleSave(delayMs?: number): void {
    debouncedSave.schedule(delayMs);
}

export function loadStorage(): void {
    modStorage = withDefaults(readSavedStorage());
    // Forget what expired while offline (old keyholder entries), so the next save drops it.
    modStorage.ledger = pruneLedger(modStorage.ledger ?? {}, undefined, Date.now());

    onPacket<{ storage?: unknown }>(SYNC_PACKET, null, (data, sender) => {
        const storage = sanitizeRemoteStorage(data?.storage);
        if (!storage || !sender || sender.IsPlayer()) return;
        // First contact: answer with our own snapshot so both sides know each other.
        if (!sender.UltimatePadlock) sendSnapshot(sender.MemberNumber);
        sender.UltimatePadlock = storage;
        for (const listener of remoteStorageListeners) listener(sender);
    });

    // ChatRoomSync is async (BC R134): share our snapshot once the room is actually loaded.
    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        // A new room: everyone there needs the snapshot, even if it did not change.
        lastBroadcast = null;
        void Promise.resolve(result).then(() => broadcast.schedule(0), () => undefined);
        return result;
    });

    sendSnapshot();
}
