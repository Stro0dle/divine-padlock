import { LEGACY_SAVE_KEYS, MOD_VERSION, SAVE_BACKUP_KEY, SAVE_KEY, STRICT_MARK_KEY } from "@/config";
import { sanitizeAttemptState } from "@/core/combination";
import { sanitizeEventLog } from "@/core/eventLog";
import { pruneLedger, sanitizeLedger } from "@/core/ledger";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { assignStrictState, sanitizeStrictState } from "@/core/strict";
import { sanitizeRemoteLock } from "@/core/remoteLock";
import { sanitizeCollarLock } from "@/core/collarLock";
import { sanitizeOwnerAbsence } from "@/core/ownerAbsence";
import { sanitizeSettingsLock } from "@/core/ownerSettings";
import { sanitizeMemberNumbers } from "@/core/updates";
import { createDefaultStorage, type ModStorage } from "@/core/types";
import { backupOf, recoverSave } from "@/core/saveBackup";
import { isRecord, repairSections } from "@/core/saveRepair";
import { hideSave, revealSave } from "@/core/saveCodec";
import { sanitizeKeyUses } from "@/core/keyUses";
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

export function storageOf(target: Character | null | undefined): ModStorage | null {
    if (!target) return null;
    return target.IsPlayer() ? modStorage : target.UltimatePadlock ?? null;
}

let unreadableSave = false;
let editedSave = false;
let savedValue: string | null = null;
let backupValue: string | null = null;

const onlineSettings = (): Record<string, unknown> | undefined => Player.OnlineSettings as unknown as Record<string, unknown> | undefined;
const extensionSettings = (): Record<string, unknown> | undefined => Player.ExtensionSettings as Record<string, unknown> | undefined;
const backupHolders = (): Record<string, unknown>[] => [onlineSettings(), extensionSettings()].filter((holder): holder is Record<string, unknown> => !!holder);

export function lastSavedValue(): string | null {
    return savedValue;
}

export function lastBackupValue(): string | null {
    return backupValue;
}

export function keepSavedValue(): boolean {
    let changed = false;
    const settings = extensionSettings();
    if (savedValue !== null && settings && settings[SAVE_KEY] !== savedValue) {
        settings[SAVE_KEY] = savedValue;
        changed = true;
    }
    for (const holder of backupHolders()) {
        if (backupValue === null || holder[SAVE_BACKUP_KEY] === backupValue) continue;
        holder[SAVE_BACKUP_KEY] = backupValue;
        changed = true;
    }
    return changed;
}

const REPAIR_GAP_MS = 10_000;
let repairedAt = -Infinity;

export function repairSave(): void {
    if (!keepSavedValue() || performance.now() - repairedAt < REPAIR_GAP_MS) return;
    repairedAt = performance.now();
    if (savedValue !== null) ServerPlayerExtensionSettingsSync(SAVE_KEY as keyof ExtensionSettings);
    if (backupValue === null) return;
    ServerPlayerExtensionSettingsSync(SAVE_BACKUP_KEY as keyof ExtensionSettings);
    if (onlineSettings()) ServerAccountUpdate.QueueData({ OnlineSettings: Player.OnlineSettings }, true);
}

export function saveWasUnreadable(): boolean {
    return unreadableSave;
}

export function saveWasEdited(): boolean {
    return editedSave;
}

const saveSeed = (): number => Player.MemberNumber ?? 0;

function unpack(raw: string): string | null {
    const base64 = revealSave(raw, saveSeed());
    return base64 === null ? null : LZString.decompressFromBase64(base64);
}

function decompress(raw: unknown): unknown {
    if (typeof raw !== "string") return null;
    try {
        const json = unpack(raw);
        return json ? JSON.parse(json) : null;
    } catch (error) {
        logger.error("Failed to read saved storage:", error);
        return null;
    }
}

const assetExists = (group: string, name: string): boolean =>
    typeof AssetGet !== "function" || !!AssetGet(Player.AssetFamily, group as AssetGroupName, name);

const LOCAL_KINDS = { backup: "b", unreadable: "u" } as const;
type LocalKind = keyof typeof LOCAL_KINDS;
// Base 36 so the key never holds the plain member number that wipe scripts look for.
const localKey = (kind: LocalKind): string => `Vq7L${LOCAL_KINDS[kind]}${Player.MemberNumber!.toString(36)}`;
const legacyLocalKey = (kind: LocalKind): string => `${LEGACY_SAVE_KEYS.local}_${kind}_${Player.MemberNumber}`;
const plainLocalKey = (kind: LocalKind): string => `Vq7L${LOCAL_KINDS[kind]}${Player.MemberNumber}`;

const stored = (holder: Record<string, unknown> | undefined, key: string, legacy: string): unknown =>
    holder?.[key] ?? holder?.[legacy];

function dropLegacySave(): void {
    const settings = extensionSettings();
    for (const key of [LEGACY_SAVE_KEYS.save, LEGACY_SAVE_KEYS.backup]) {
        if (!settings || typeof settings[key] !== "string") continue;
        settings[key] = null;
        ServerPlayerExtensionSettingsSync(key as keyof ExtensionSettings);
    }
    const online = onlineSettings();
    if (online && LEGACY_SAVE_KEYS.backup in online) {
        delete online[LEGACY_SAVE_KEYS.backup];
        ServerAccountUpdate.QueueData({ OnlineSettings: Player.OnlineSettings }, true);
    }
    try {
        for (const kind of Object.keys(LOCAL_KINDS) as LocalKind[]) {
            const plain = localStorage.getItem(plainLocalKey(kind));
            if (plain !== null) {
                if (localStorage.getItem(localKey(kind)) === null) localStorage.setItem(localKey(kind), plain);
                localStorage.removeItem(plainLocalKey(kind));
            }
            const old = localStorage.getItem(legacyLocalKey(kind));
            if (old === null) continue;
            if (kind === "unreadable" && localStorage.getItem(localKey(kind)) === null) localStorage.setItem(localKey(kind), old);
            localStorage.removeItem(legacyLocalKey(kind));
        }
    } catch {
    }
}

function keepLocal(kind: LocalKind, value: string): void {
    try {
        localStorage.setItem(localKey(kind), value);
    } catch {
    }
}

function readLocalBackup(): unknown {
    try {
        return decompress(localStorage.getItem(localKey("backup")) ?? localStorage.getItem(plainLocalKey("backup")) ?? localStorage.getItem(legacyLocalKey("backup")));
    } catch {
        return null;
    }
}

function readSavedStorage(): ModStorage | null {
    const raw = stored(extensionSettings(), SAVE_KEY, LEGACY_SAVE_KEYS.save);
    const backups = backupHolders().map((holder) => decompress(stored(holder, SAVE_BACKUP_KEY, LEGACY_SAVE_KEYS.backup)));
    const parsed = decompress(raw);
    const readable = typeof raw !== "string" || isRecord(parsed);
    if (typeof raw === "string" && !readable) keepLocal("unreadable", raw);
    if (!isRecord(parsed) && !backups.some(isRecord)) backups.push(readLocalBackup());
    const { storage, edited } = recoverSave(parsed, readable, backups, assetExists);
    if (storage && storage !== parsed) {
        editedSave = edited;
        logger.warn("Saved storage did not match its backup, restored from the backup.");
        return storage as unknown as ModStorage;
    }
    if (typeof raw !== "string") return null;
    if (storage) {
        savedValue = raw;
        return storage as unknown as ModStorage;
    }
    logger.error("Saved storage unreadable, starting fresh; a copy is kept in localStorage.");
    unreadableSave = true;
    return null;
}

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

function withDefaults(storage: ModStorage | null): ModStorage {
    const defaults = createDefaultStorage(MOD_VERSION);
    if (!storage) return defaults;
    repairSections(storage as unknown as Record<string, unknown>);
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
    const keyUses = sanitizeKeyUses(storage.keyUses);
    if (keyUses.length > 0) storage.keyUses = keyUses;
    else delete storage.keyUses;
    assignStrictState(padlock, sanitizeStrictState(padlock as Record<string, unknown>));
    const collarLock = sanitizeCollarLock(padlock as Record<string, unknown>);
    delete padlock.collarLockedTo;
    delete padlock.collarLockedToName;
    Object.assign(padlock, collarLock);
    const settingsLock = sanitizeSettingsLock(padlock as Record<string, unknown>);
    delete padlock.settingsLockedBy;
    delete padlock.settingsLockedByName;
    Object.assign(padlock, settingsLock);
    const absence = sanitizeOwnerAbsence(padlock as Record<string, unknown>);
    delete padlock.ownerSeenAt;
    delete padlock.ownerSeenBy;
    Object.assign(padlock, absence);
    if (padlock.antiGarbleOff !== true) delete padlock.antiGarbleOff;
    if (padlock.antiDeafOff !== true) delete padlock.antiDeafOff;
    if (padlock.deafOocOff !== true) delete padlock.deafOocOff;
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
    if (Object.keys(padlock.locks ?? {}).length > 0) padlock.enabled = true;
    if (padlock.strict === true) padlock.enabled = true;
    return storage;
}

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

let lastWritten: string | null = null;
let lastBackup: string | null = null;

function writeBackup(): void {
    const json = JSON.stringify(backupOf(modStorage as unknown as Record<string, unknown>));
    if (json === lastBackup) return;
    const value = packed(json);
    if (value === null) return;
    lastBackup = json;
    backupValue = value;
    keepLocal("backup", backupValue);
    const online = onlineSettings();
    if (online) {
        online[SAVE_BACKUP_KEY] = backupValue;
        ServerAccountUpdate.QueueData({ OnlineSettings: Player.OnlineSettings }, true);
    }
    const settings = extensionSettings();
    if (settings) {
        settings[SAVE_BACKUP_KEY] = backupValue;
        ServerPlayerExtensionSettingsSync(SAVE_BACKUP_KEY as keyof ExtensionSettings);
    }
}

function packed(json: string): string | null {
    const value = hideSave(LZString.compressToBase64(json), saveSeed());
    return unpack(value) === json ? value : null;
}

function writeStorage(): void {
    let json: string;
    let value: string | null;
    try {
        json = JSON.stringify(modStorage);
        if (json === lastWritten) return;
        value = packed(json);
    } catch (error) {
        logger.error("Failed to pack storage, the previous save is kept:", error);
        return;
    }
    if (value === null) {
        logger.error("Packed storage did not read back, the previous save is kept.");
        return;
    }
    lastWritten = json;
    savedValue = value;
    (Player.ExtensionSettings as Record<string, unknown>)[SAVE_KEY] = savedValue;
    ServerPlayerExtensionSettingsSync(SAVE_KEY as keyof ExtensionSettings);
    writeBackup();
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

const debouncedPersist = debounce(writeStorage, 1000);
export function schedulePersist(delayMs?: number): void {
    debouncedPersist.schedule(delayMs);
}

const debouncedSave = debounce(saveStorage, 800);
export function scheduleSave(delayMs?: number): void {
    debouncedSave.schedule(delayMs);
}

export function loadStorage(): void {
    let saved: ModStorage | null = null;
    try {
        saved = readSavedStorage();
    } catch (error) {
        logger.error("Saved storage could not be read:", error);
    }
    try {
        modStorage = withDefaults(saved);
    } catch (error) {
        logger.error("Saved storage could not be repaired, keeping only the padlocks:", error);
        const raw = stored(extensionSettings(), SAVE_KEY, LEGACY_SAVE_KEYS.save);
        if (typeof raw === "string") keepLocal("unreadable", raw);
        const kept = recoverSave(null, false, [backupOf((saved ?? {}) as unknown as Record<string, unknown>)]).storage;
        try {
            modStorage = withDefaults(kept as unknown as ModStorage | null);
        } catch {
            modStorage = createDefaultStorage(MOD_VERSION);
        }
    }
    restorePermanentStrict(modStorage);
    modStorage.ledger = pruneLedger(modStorage.ledger ?? {}, undefined, Date.now());
    writeStorage();
    if (savedValue !== null && backupValue !== null && extensionSettings()?.[SAVE_KEY] === savedValue) dropLegacySave();

    onPacket<{ storage?: unknown }>(SYNC_PACKET, null, (data, sender) => {
        const storage = sanitizeRemoteStorage(data?.storage);
        if (!storage || !sender || sender.IsPlayer()) return;
        if (!sender.UltimatePadlock) sendSnapshot(sender.MemberNumber);
        sender.UltimatePadlock = storage;
        for (const listener of remoteStorageListeners) listener(sender);
    });

    // ChatRoomSync is async since BC R134: broadcast once the room is loaded.
    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        lastBroadcast = null;
        void Promise.resolve(result).then(() => broadcast.schedule(0), () => undefined);
        return result;
    });

    sendSnapshot();
}
