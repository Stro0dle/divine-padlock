import { tighterConfig } from "./ledger";
import { mergeOwnerAbsence } from "./ownerAbsence";
import { PUT_ROLES } from "./roles";
import { repairLocks } from "./saveRepair";
import type { PadlockConfig } from "./types";
import { isRecord } from "./guards";
import { isEraseTime } from "./eraseDelay";

const BACKUP_KEYS = [
    "enabled", "putMinimumRole", "locks", "synced", "outfit",
    "strict", "strictSince", "strictBy", "strictByName", "strictPermanent", "strictPermanentSince", "strictLockedBy", "strictLockedByName", "allowStrictLock",
    "collarLockedTo", "collarLockedToName", "settingsLockedBy", "settingsLockedByName", "lockedInteractions", "ownerSeenAt", "ownerSeenBy", "eraseAt"
] as const;

const FLAGS = ["enabled", "strict", "strictPermanent"] as const;
const PAIRS = [["strictLockedBy", "strictLockedByName"], ["collarLockedTo", "collarLockedToName"], ["settingsLockedBy", "settingsLockedByName"]] as const;

export function backupOf(storage: Record<string, unknown>): Record<string, unknown> {
    const padlock = isRecord(storage.padlock) ? storage.padlock : {};
    const backup: Record<string, unknown> = {};
    for (const key of BACKUP_KEYS) if (padlock[key] !== undefined) backup[key] = padlock[key];
    return backup;
}

const rank = (role: unknown): number => PUT_ROLES.indexOf(role as never);

type Entry = Record<string, unknown> & { item: { name: string } };
type ItemExists = (group: string, name: string) => boolean;

const isEntry = (value: unknown): value is Entry => isRecord(value) && isRecord(value.item) && typeof value.item.name === "string";
const ONE_WAY = ["soleKey", "preventCheatCommands", "preventCheatButtons", "onlineTimer", "bothTimers"] as const;
const numbers = (entries: readonly Entry[], key: string): number[] =>
    entries.map((entry) => entry[key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value));

function majority(entries: readonly Entry[]): Entry {
    const counts = new Map<string, number>();
    let best = entries[0]!;
    let bestCount = 0;
    for (const entry of entries) {
        const key = JSON.stringify(entry);
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        if (count > bestCount) [best, bestCount] = [entry, count];
    }
    return best;
}

function mergeEntries(entries: readonly Entry[]): Entry {
    const first = JSON.stringify(entries[0]);
    if (entries.every((entry) => JSON.stringify(entry) === first)) return entries[0]!;
    let merged = { ...majority(entries) };
    for (const entry of entries) merged = tighterConfig(entry as PadlockConfig, merged as PadlockConfig) as Entry;
    for (const key of ONE_WAY) if (entries.some((entry) => entry[key] === true)) merged[key] = true;
    const penalties = numbers(entries, "penaltyMinutes");
    if (penalties.length > 0) merged.penaltyMinutes = Math.max(...penalties);
    const placed = numbers(entries, "placedAt");
    if (placed.length > 0) merged.placedAt = Math.min(...placed);
    return merged;
}

function mergeLocks(padlock: Record<string, unknown>, copies: readonly Record<string, unknown>[], itemExists?: ItemExists): void {
    const versions = [padlock.locks, ...copies.map((copy) => copy.locks)].map(repairLocks).filter(isRecord);
    const groups = new Set(versions.flatMap((locks) => Object.keys(locks)));
    groups.delete("__proto__");
    if (groups.size === 0) return;
    const locks: Record<string, unknown> = {};
    for (const group of groups) {
        const found = versions.map((locks) => locks[group]).filter((entry) => entry !== undefined);
        let entries = found.filter(isEntry);
        const real = itemExists ? entries.filter((entry) => itemExists(group, entry.item.name)) : entries;
        if (real.length > 0) entries = real;
        locks[group] = entries.length > 0 ? mergeEntries(entries) : found[0];
    }
    padlock.locks = locks;
}

function mergeCopy(padlock: Record<string, unknown>, copy: Record<string, unknown>): void {
    mergeOwnerAbsence(padlock, copy);
    if (isEraseTime(padlock.eraseAt) && isEraseTime(copy.eraseAt)) padlock.eraseAt = Math.max(padlock.eraseAt, copy.eraseAt);
    else delete padlock.eraseAt;
    for (const flag of FLAGS) if (copy[flag] === true) padlock[flag] = true;
    if (copy.strict === true) {
        for (const key of ["strictSince", "strictBy", "strictByName", "strictPermanentSince", "allowStrictLock"] as const) {
            if (padlock[key] === undefined && copy[key] !== undefined) padlock[key] = copy[key];
        }
    }
    for (const [key, name] of PAIRS) {
        if (padlock[key] !== undefined || copy[key] === undefined) continue;
        padlock[key] = copy[key];
        if (copy[name] !== undefined) padlock[name] = copy[name];
    }
    for (const key of ["synced", "outfit", "lockedInteractions"] as const) {
        if (padlock[key] === undefined && copy[key] !== undefined) padlock[key] = copy[key];
    }
    if (copy.putMinimumRole !== undefined && rank(copy.putMinimumRole) !== -1 &&
        (padlock.putMinimumRole === undefined || rank(copy.putMinimumRole) < rank(padlock.putMinimumRole))) {
        padlock.putMinimumRole = copy.putMinimumRole;
    }
}

interface RecoveredSave {
    storage: Record<string, unknown> | null
    edited: boolean
}

export function recoverSave(saved: unknown, readable: boolean, backups: readonly unknown[], itemExists?: ItemExists): RecoveredSave {
    const current = isRecord(saved) ? saved : null;
    const copies = backups.filter(isRecord);
    if (copies.length === 0) return { storage: current, edited: false };
    const padlock: Record<string, unknown> = isRecord(current?.padlock) ? { ...current.padlock } : {};
    const before = JSON.stringify(backupOf({ padlock }));
    mergeLocks(padlock, copies, itemExists);
    for (const copy of copies) mergeCopy(padlock, copy);
    if (current && JSON.stringify(backupOf({ padlock })) === before) return { storage: current, edited: false };
    return { storage: { ...current, padlock }, edited: readable };
}
