import { cloneDeep } from "lodash-es";
import { canPutPadlock, canSetKeyHolderRole, canUseBaseLock, hasKeyByRole, KeyHolderRole, minimumRoleForBaseLock, BaseLock, type Relationship } from "@/core/roles";
import { findSyncedConfig, isGroupSyncedWith, pruneSyncedConfigs, withGroupsAssigned, withoutGroups } from "@/core/syncGroups";
import type { RemovalKind } from "@/core/eventLog";
import type { PadlockConfig, PadlockEntry, PadlockSettings, SavedItem } from "@/core/types";
import { modStorage, storageOf } from "@/storage";
import { eventTime, trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { groupOf, hasBaseLock, isMarked, lockedBy, mark } from "./marker";
import { baseLockChangeContext, relationshipBetween, relationshipWithPlayer } from "./relations";

type Group = AssetGroupItemName;

export function playerLocks(): Partial<Record<Group, PadlockEntry>> {
    return (modStorage.padlock.locks ??= {});
}

export function playerLockGroups(): Group[] {
    return Object.keys(modStorage.padlock.locks ?? {}) as Group[];
}

export function playerCheatsBlocked(): boolean {
    const groups = playerLockGroups();
    if (groups.length === 0) return false;
    if (modStorage.padlock.strict === true) return true;
    return !!modStorage.padlock.enabled && groups.some((group) => getPadlockSettings(Player, group)?.preventCheatCommands);
}

/** The entry, or its synced configuration if synced. */
export function getPadlockSettings(target: Character | null | undefined, group: Group): PadlockSettings | null {
    const storage = storageOf(target);
    const entry = storage?.padlock.locks?.[group];
    if (!entry) return null;
    const synced = findSyncedConfig(storage.padlock.synced, group);
    const settings = synced ? { ...synced, item: entry.item, owner: entry.owner } : entry;
    // Strict mode forces the cheat protections on, whatever the stored config says.
    return storage.padlock.strict ? { ...settings, preventCheatButtons: true, preventCheatCommands: true } : settings;
}

/** Marker, or a base lock matching a known entry. */
export function isUltimatePadlock(item: Item | null | undefined, target?: Character | null): boolean {
    if (!item) return false;
    if (isMarked(item)) return true;
    if (!target || !hasBaseLock(item)) return false;
    return getPadlockSettings(target, groupOf(item))?.item.name === item.Asset.Name;
}

/** The synced config if any, else the padlock entry. */
export function storedTimerConfig(group: Group): PadlockConfig | undefined {
    return modStorage.padlock.synced?.find((config) => config.groupNames?.includes(group)) ?? playerLocks()[group];
}

export function hasKeyToPadlock(group: Group, actor: Character, wearer: Character): boolean {
    if (!actor.CanInteract()) return false;
    return holdsKeyTo(group, actor, wearer);
}

/** How long the wearer can still change or remove a padlock they put on themselves. */
export const SELF_SETUP_MS = 5 * 60_000;

export function isSelfPlaced(wearer: Character, group: Group): boolean {
    const entry = storageOf(wearer)?.padlock.locks?.[group];
    return !!entry && entry.owner === wearer.MemberNumber;
}

/** `null` once the setup window is over or the time is unknown (fails closed). */
export function selfSetupEndsAt(wearer: Character, group: Group): number | null {
    const entry = storageOf(wearer)?.padlock.locks?.[group];
    if (!entry || entry.owner !== wearer.MemberNumber || typeof entry.placedAt !== "number") return null;
    const end = entry.placedAt + SELF_SETUP_MS;
    const now = trustedNow();
    return now !== null && now < end ? end : null;
}

/** Only the placer (never the wearer) and the wearer's BC owner hold a key; no combination opens it. */
export function hasSoleKey(wearer: Character | null | undefined, group: Group): boolean {
    const settings = getPadlockSettings(wearer, group);
    return !!settings?.soleKey && settings.owner !== wearer?.MemberNumber;
}

/** Like {@link hasKeyToPadlock}, ignoring whether `actor` can use their hands. */
export function holdsKeyTo(group: Group, actor: Character, wearer: Character): boolean {
    const member = actor.MemberNumber;
    if (member === undefined) return false;
    return holdsKeyAs(group, member, wearer, () => relationshipBetween(actor, wearer));
}

function holdsKeyAs(group: Group, member: number, wearer: Character, relationship: () => Relationship): boolean {
    const settings = getPadlockSettings(wearer, group);
    if (!settings) return false;
    // Self-placed: no key for the wearer once the setup window is over.
    if (member === wearer.MemberNumber && settings.owner === member) return selfSetupEndsAt(wearer, group) !== null;
    if (settings.soleKey && settings.owner !== wearer.MemberNumber) return member === settings.owner || relationship().isOwner;
    if (member === settings.owner || settings.memberNumbers?.includes(member)) return true;
    return hasKeyByRole(settings.minimumRole, relationship());
}

/** The wearer is held too, unless she holds a key (self-setup window, listed member). */
function outfitLocked(wearer: Character, holdsKey: (group: Group) => boolean): boolean {
    const storage = storageOf(wearer);
    if (!storage?.padlock.enabled) return false;
    return (Object.keys(storage.padlock.locks ?? {}) as Group[]).some((group) =>
        !!getPadlockSettings(wearer, group)?.lockOutfit && !holdsKey(group));
}

export function outfitLockedFor(actor: Character, wearer: Character): boolean {
    return outfitLocked(wearer, (group) => holdsKeyTo(group, actor, wearer));
}

/** Works for absent members. */
export function memberHoldsKeyTo(group: Group, member: number): boolean {
    return holdsKeyAs(group, member, Player, () => relationshipWithPlayer(member));
}

export function playerOutfitLockedFor(member: number): boolean {
    return outfitLocked(Player, (group) => memberHoldsKeyTo(group, member));
}

export function canPutPadlockOn(actor: Character, wearer: Character): boolean {
    const storage = storageOf(wearer);
    if (!storage?.padlock.enabled) return false;
    return canPutPadlock(storage.padlock.putMinimumRole, relationshipBetween(actor, wearer));
}

export function canSetKeyHolderRoleOn(actor: Character, wearer: Character, role: KeyHolderRole): boolean {
    return canSetKeyHolderRole(role, relationshipBetween(actor, wearer));
}

export function canUseBaseLockOn(actor: Character, wearer: Character, padlockOwner: number, baseLock: BaseLock): boolean {
    return canUseBaseLock(baseLock, baseLockChangeContext(actor, wearer, padlockOwner));
}

export function isGroupSyncedWithConfig(target: Character, group: Group, config: PadlockConfig): boolean {
    return isGroupSyncedWith(storageOf(target)?.padlock.synced, group, config);
}

/** So editing this padlock alone starts from the settings it really has. */
export function materializeSyncedConfig(group: Group): void {
    const entry = playerLocks()[group];
    const synced = findSyncedConfig(modStorage.padlock.synced, group);
    if (!entry || !synced) return;
    const next: PadlockEntry = { ...cloneDeep(synced), item: entry.item, owner: entry.owner };
    if (entry.placedAt !== undefined) next.placedAt = entry.placedAt;
    playerLocks()[group] = next;
}

/** Leaves its sync group with the settings it had there. */
export function detachFromSync(group: Group): PadlockEntry | undefined {
    materializeSyncedConfig(group);
    unsyncGroups([group]);
    return playerLocks()[group];
}

export function unsyncGroups(groups: readonly Group[]): void {
    if (!modStorage.padlock.synced) return;
    modStorage.padlock.synced = withoutGroups(modStorage.padlock.synced, groups);
}

export function assignSyncedConfig(groups: readonly Group[], config: PadlockConfig): Group[] {
    const locks = playerLocks();
    const valid = [...new Set(groups)].filter((g) => locks[g]);
    if (valid.length > 0) modStorage.padlock.synced = withGroupsAssigned(modStorage.padlock.synced, valid, config);
    return valid;
}

export function pruneOrphanedSync(): boolean {
    const locks = modStorage.padlock.locks ?? {};
    const { list, changed } = pruneSyncedConfigs(modStorage.padlock.synced, (g) => Boolean(locks[g]));
    if (changed) modStorage.padlock.synced = list;
    return changed;
}

/** Logged so keyholders can tell a removal from tampering. */
export interface RemovalReason {
    kind: RemovalKind
    by?: number
}

export function removePadlockEntry(group: Group, reason: RemovalReason): void {
    const entry = playerLocks()[group];
    delete playerLocks()[group];
    unsyncGroups([group]);
    if (entry) logPadlockEvent({ kind: reason.kind, group, by: reason.by, detail: entry.item.name });
}

export function getSavedItemData(item: Item): SavedItem {
    return cloneDeep({
        name: item.Asset.Name,
        color: item.Color,
        craft: item.Craft,
        property: ItemPropertiesCompress(item)
    });
}

export function registerPadlock(group: Group, ownerId: number): void {
    const item = InventoryGet(Player, group);
    if (!item) return;
    // A brand-new padlock never inherits a stale synced configuration.
    unsyncGroups([group]);
    mark(item);
    const entry: PadlockEntry = { item: getSavedItemData(item), owner: ownerId, placedAt: eventTime() };
    const baseLock = lockedBy(item);
    if (baseLock && baseLock !== BaseLock.EXCLUSIVE) {
        entry.baseLock = baseLock;
        entry.minimumRole = minimumRoleForBaseLock(baseLock);
    }
    if (modStorage.padlock.strict) {
        entry.preventCheatButtons = true;
        entry.preventCheatCommands = true;
    }
    playerLocks()[group] = entry;
    logPadlockEvent({ kind: "locked", group, by: ownerId, detail: entry.item.name });
}
