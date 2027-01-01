import { LEGACY_SAVE_KEYS, MOD_VERSION, SAVE_BACKUP_KEY, SAVE_KEY, STRICT_MARK_KEY, STRICT_MARK_VALUE } from "@/config";
import { sanitizeAttemptState } from "@/core/combination";
import { packEventLog, sanitizeOwnEventLog } from "@/core/eventLog";
import { keepPlacedBy, pruneLedger, sanitizeLedger } from "@/core/ledger";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { assignStrictState, sanitizeStrictState } from "@/core/strict";
import { sanitizeRemoteLock } from "@/core/remoteLock";
import { sanitizeCollarLock } from "@/core/collarLock";
import { sanitizeOwnerAbsence } from "@/core/ownerAbsence";
import { sanitizeSettingsLock } from "@/core/ownerSettings";
import { sanitizeMemberNumbers } from "@/core/updates";
import { createDefaultStorage, type ModStorage } from "@/core/types";
import { backupOf, recoverSave } from "@/core/saveBackup";
import { isRecord } from "@/core/guards";
import { repairSections } from "@/core/saveRepair";
import { moveOutfitLocks } from "@/core/outfitLockUpgrade";
import { hideSave, revealSave } from "@/core/saveCodec";
import { sanitizeKeyUses } from "@/core/keyUses";
import { isPutRole } from "@/core/roles";
import { isEraseTime } from "@/core/eraseDelay";
import { isInteractionLevel } from "@/core/interactions";
import { sanitizeSlotLock } from "@/core/slotLock";
import { BLOCK_FLAGS, sanitizeBlockedBy } from "@/core/antiDeaf";
import { debounce, hook, HookPriority } from "@/sdk/hooks";
import { logger, runStep } from "@/sdk/log";
import { onPacket, sendPacket } from "@/sdk/messaging";
import { clearLocalCopies, keepUnreadable, tidyLocalCopies } from "./localCopies";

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
    const online = onlineSettings();
    if (backupValue !== null && online && online[SAVE_BACKUP_KEY] !== backupValue) {
        online[SAVE_BACKUP_KEY] = backupValue;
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
    if (backupValue !== null && onlineSettings()) ServerAccountUpdate.QueueData({ OnlineSettings: Player.OnlineSettings }, true);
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

const stored = (holder: Record<string, unknown> | undefined, key: string, legacy: string): unknown =>
    holder?.[key] ?? holder?.[legacy];

function clearExtensionSettings(keys: readonly string[]): void {
    const settings = extensionSettings();
    for (const key of keys) {
        if (!settings || typeof settings[key] !== "string") continue;
        settings[key] = null;
        ServerPlayerExtensionSettingsSync(key as keyof ExtensionSettings);
    }
}

function clearOnlineSettings(keys: readonly string[]): void {
    const online = onlineSettings();
    if (!online || !keys.some((key) => key in online)) return;
    for (const key of keys) delete online[key];
    ServerAccountUpdate.QueueData({ OnlineSettings: Player.OnlineSettings }, true);
}

export function unmarkPermanentStrict(): void {
    const shared = Player.OnlineSharedSettings as unknown as Record<string, unknown> | undefined;
    if (!shared || !(STRICT_MARK_KEY in shared)) return;
    delete shared[STRICT_MARK_KEY];
    ServerAccountUpdate.QueueData({ OnlineSharedSettings: Player.OnlineSharedSettings }, true);
}

function dropLegacySave(): void {
    clearExtensionSettings([SAVE_BACKUP_KEY, LEGACY_SAVE_KEYS.save, LEGACY_SAVE_KEYS.backup]);
    clearOnlineSettings([LEGACY_SAVE_KEYS.backup]);
    tidyLocalCopies();
}

function readSavedStorage(): ModStorage | null {
    const raw = stored(extensionSettings(), SAVE_KEY, LEGACY_SAVE_KEYS.save);
    const backups = backupHolders().map((holder) => decompress(stored(holder, SAVE_BACKUP_KEY, LEGACY_SAVE_KEYS.backup)));
    const parsed = decompress(raw);
    const readable = typeof raw !== "string" || isRecord(parsed);
    if (typeof raw === "string" && !readable) keepUnreadable(raw);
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
    if (shared?.[STRICT_MARK_KEY] !== STRICT_MARK_VALUE || storage.padlock.strictPermanent) return;
    storage.padlock.strict = true;
    storage.padlock.strictPermanent = true;
    storage.padlock.strictPermanentSince = Date.now();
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
    moveOutfitLocks(padlock as Record<string, unknown>);
    padlock.attempts = sanitizeAttemptState(padlock.attempts);
    padlock.log = sanitizeOwnEventLog(padlock.log);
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
    if (!isInteractionLevel(padlock.lockedInteractions)) delete padlock.lockedInteractions;
    if (padlock.interactionsLocked !== true) delete padlock.interactionsLocked;
    if (!isPutRole(padlock.interactionsRole)) delete padlock.interactionsRole;
    const absence = sanitizeOwnerAbsence(padlock as Record<string, unknown>);
    delete padlock.ownerSeenAt;
    delete padlock.ownerSeenBy;
    Object.assign(padlock, absence);
    if (padlock.hideFriends !== true) delete padlock.hideFriends;
    if (!isPutRole(padlock.hideFriendsRole)) delete padlock.hideFriendsRole;
    for (const list of ["visibleFriends", "slotsMembers"] as const) {
        const members = sanitizeMemberNumbers(padlock[list]);
        if (members.length) padlock[list] = members;
        else delete padlock[list];
    }
    if (padlock.antiGarbleOff !== true) delete padlock.antiGarbleOff;
    if (padlock.antiDeafOff !== true) delete padlock.antiDeafOff;
    if (padlock.deafOocOff !== true) delete padlock.deafOocOff;
    if (!isPutRole(padlock.antiDeafRole)) delete padlock.antiDeafRole;
    if (!isPutRole(padlock.antiGarbleRole)) delete padlock.antiGarbleRole;
    if (padlock.bcxOff !== true) delete padlock.bcxOff;
    if (!isPutRole(padlock.bcxRole)) delete padlock.bcxRole;
    if (padlock.itemRemovalOff !== true) delete padlock.itemRemovalOff;
    if (padlock.clothChangesOff !== true) delete padlock.clothChangesOff;
    if (!isPutRole(padlock.clothesRole)) delete padlock.clothesRole;
    if (!isPutRole(padlock.changesRole)) delete padlock.changesRole;
    if (!isPutRole(padlock.slotsRole)) delete padlock.slotsRole;
    const slotLock = sanitizeSlotLock(padlock.slotLock);
    if (slotLock) padlock.slotLock = slotLock;
    else delete padlock.slotLock;
    const blockedBy = sanitizeBlockedBy(padlock.blockedBy, (kind) => padlock[BLOCK_FLAGS[kind]] === true);
    if (blockedBy) padlock.blockedBy = blockedBy;
    else delete padlock.blockedBy;
    if (!isEraseTime(padlock.eraseAt)) delete padlock.eraseAt;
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
    const storage = buildPublicSnapshot(modStorage, MOD_VERSION, target !== undefined && Player.IsOwnedByMemberNumber(target));
    if (target !== undefined) return void sendPacket(SYNC_PACKET, { storage, answer: true }, target);
    const owner = Player.Ownership?.MemberNumber;
    const { visibleFriends } = modStorage.padlock;
    const json = JSON.stringify([storage, owner, visibleFriends]);
    if (json === lastBroadcast) return;
    const entering = lastBroadcast === null;
    lastBroadcast = json;
    sendPacket(SYNC_PACKET, entering ? { storage, hello: true } : { storage });
    if (visibleFriends?.length && owner !== undefined && ChatRoomCharacter.some((c) => c.MemberNumber === owner)) sendSnapshot(owner);
}

const broadcast = debounce(() => sendSnapshot(), 250);

let lastWritten: string | null = null;
let writtenAt = -Infinity;
let lastBackup: string | null = null;

function writeBackup(): void {
    const json = JSON.stringify(backupOf(modStorage as unknown as Record<string, unknown>));
    if (json === lastBackup) return;
    const value = packed(json);
    if (value === null) return;
    lastBackup = json;
    backupValue = value;
    const online = onlineSettings();
    if (!online) return;
    online[SAVE_BACKUP_KEY] = backupValue;
    ServerAccountUpdate.QueueData({ OnlineSettings: Player.OnlineSettings }, true);
}

function packed(json: string): string | null {
    const value = hideSave(LZString.compressToBase64(json), saveSeed());
    return unpack(value) === json ? value : null;
}

const storedForm = (storage: ModStorage) => storage.padlock.log ? { ...storage, padlock: { ...storage.padlock, log: packEventLog(storage.padlock.log) } } : storage;

let erased = false;

function writeStorage(): void {
    if (erased) return;
    let json: string;
    let value: string | null;
    try {
        json = JSON.stringify(storedForm(modStorage));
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
    writtenAt = performance.now();
    savedValue = value;
    (Player.ExtensionSettings as Record<string, unknown>)[SAVE_KEY] = savedValue;
    ServerPlayerExtensionSettingsSync(SAVE_KEY as keyof ExtensionSettings);
    writeBackup();
}

export function resendSave(since: number): void {
    if (writtenAt < since) return;
    lastWritten = null;
    lastBackup = null;
    writeStorage();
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

export function eraseStorage(): void {
    erased = true;
    debouncedPersist.cancel();
    debouncedSave.cancel();
    savedValue = null;
    backupValue = null;
    lastWritten = null;
    lastBackup = null;
    modStorage = createDefaultStorage(MOD_VERSION);
    clearExtensionSettings([SAVE_KEY, SAVE_BACKUP_KEY, LEGACY_SAVE_KEYS.save, LEGACY_SAVE_KEYS.backup]);
    clearOnlineSettings([SAVE_BACKUP_KEY, LEGACY_SAVE_KEYS.backup]);
    unmarkPermanentStrict();
    clearLocalCopies();
    lastBroadcast = null;
    sendSnapshot();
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
        if (typeof raw === "string") keepUnreadable(raw);
        const kept = recoverSave(null, false, [backupOf((saved ?? {}) as Record<string, unknown>)]).storage;
        try {
            modStorage = withDefaults(kept as ModStorage | null);
        } catch {
            modStorage = createDefaultStorage(MOD_VERSION);
        }
    }
    restorePermanentStrict(modStorage);
    if (!modStorage.padlock.strictPermanent) unmarkPermanentStrict();
    modStorage.ledger = pruneLedger(keepPlacedBy(modStorage.ledger ?? {}, Player.MemberNumber!), undefined, Date.now());
    writeStorage();
    if (savedValue !== null && backupValue !== null && extensionSettings()?.[SAVE_KEY] === savedValue) dropLegacySave();

    onPacket<{ storage?: unknown; answer?: unknown; hello?: unknown }>(SYNC_PACKET, null, (data, sender) => {
        const storage = sanitizeRemoteStorage(data?.storage);
        if (!storage || !sender || sender.IsPlayer()) return;
        // Someone we know may have forgotten us: BC drops its characters on a kick.
        if (data.hello === true || (!sender.UltimatePadlock && data.answer !== true)) sendSnapshot(sender.MemberNumber);
        sender.UltimatePadlock = storage;
        for (const listener of remoteStorageListeners) runStep(() => listener(sender));
    });

    // ChatRoomSync is async since BC R134: broadcast once the room is loaded.
    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        void Promise.resolve(result).then(() => {
            lastBroadcast = null;
            broadcast.schedule(0);
        }, () => undefined);
        return result;
    });

    sendSnapshot();
}
