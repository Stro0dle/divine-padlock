import { cloneDeep } from "lodash-es";
import { canPutPadlock, canSetKeyHolderRole, canUseBaseLock, hasKeyByRole, isBaseLockApplicable, KeyHolderRole, meetsRole, minimumRoleForBaseLock, BaseLock, PutRole, type Relationship } from "@/core/roles";
import { DEFAULT_ANTI_DEAF_ROLE } from "@/core/antiDeaf";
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

export function getPadlockSettings(target: Character | null | undefined, group: Group): PadlockSettings | null {
    const storage = storageOf(target);
    const entry = storage?.padlock.locks?.[group];
    if (!entry) return null;
    const synced = findSyncedConfig(storage.padlock.synced, group);
    const settings = synced ? { ...synced, item: entry.item, owner: entry.owner } : entry;
    return storage.padlock.strict ? { ...settings, preventCheatButtons: true, preventCheatCommands: true } : settings;
}

export function isUltimatePadlock(item: Item | null | undefined, target?: Character | null): boolean {
    if (!item) return false;
    if (isMarked(item)) return true;
    if (!target || !hasBaseLock(item)) return false;
    return getPadlockSettings(target, groupOf(item))?.item.name === item.Asset.Name;
}

export function storedTimerConfig(group: Group): PadlockConfig | undefined {
    return modStorage.padlock.synced?.find((config) => config.groupNames?.includes(group)) ?? playerLocks()[group];
}

export function hasKeyToPadlock(group: Group, actor: Character, wearer: Character): boolean {
    if (!actor.CanInteract()) return false;
    return holdsKeyTo(group, actor, wearer);
}

const SELF_SETUP_MS = 5 * 60_000;

export function isSelfPlaced(wearer: Character, group: Group): boolean {
    const entry = storageOf(wearer)?.padlock.locks?.[group];
    return !!entry && entry.owner === wearer.MemberNumber;
}

export function selfSetupEndsAt(wearer: Character, group: Group): number | null {
    const entry = storageOf(wearer)?.padlock.locks?.[group];
    if (!entry || entry.owner !== wearer.MemberNumber || typeof entry.placedAt !== "number") return null;
    const end = entry.placedAt + SELF_SETUP_MS;
    const now = trustedNow();
    return now !== null && now < end ? end : null;
}

export function hasSoleKey(wearer: Character | null | undefined, group: Group): boolean {
    const settings = getPadlockSettings(wearer, group);
    return !!settings?.soleKey && settings.owner !== wearer?.MemberNumber;
}

export function holdsKeyTo(group: Group, actor: Character, wearer: Character): boolean {
    const member = actor.MemberNumber;
    if (member === undefined) return false;
    return holdsKeyAs(group, member, wearer, () => relationshipBetween(actor, wearer));
}

function lacksMistressKey(settings: PadlockSettings, member: number, { isLover, isOwner }: Relationship): boolean {
    return settings.baseLock === BaseLock.MISTRESS && member === Player.MemberNumber && !isLover && !isOwner && !InventoryAvailable(Player, "MistressPadlockKey", "ItemMisc");
}

function holdsKeyAs(group: Group, member: number, wearer: Character, relationship: () => Relationship): boolean {
    const settings = getPadlockSettings(wearer, group);
    if (!settings) return false;
    if (member === wearer.MemberNumber && settings.owner === member) return selfSetupEndsAt(wearer, group) !== null;
    if (settings.soleKey && settings.owner !== wearer.MemberNumber) return member === settings.owner || (member !== wearer.MemberNumber && relationship().isOwner);
    if (member === settings.owner || settings.memberNumbers?.includes(member)) return true;
    const bond = relationship();
    return hasKeyByRole(settings.minimumRole, bond) && !lacksMistressKey(settings, member, bond);
}

function outfitLocked(wearer: Character, relationship: Relationship): boolean {
    const padlock = storageOf(wearer)?.padlock;
    if (!padlock?.enabled || !padlock.clothChangesOff || Object.keys(padlock.locks ?? {}).length === 0) return false;
    return relationship.isSelf || !meetsRole(padlock.clothesRole ?? PutRole.PUBLIC, relationship);
}

export function outfitLockedFor(actor: Character, wearer: Character): boolean {
    return outfitLocked(wearer, relationshipBetween(actor, wearer));
}

export function slotHeld(wearer: Character, group: string): boolean {
    const padlock = storageOf(wearer)?.padlock;
    const locks = padlock?.locks ?? {};
    return !!padlock?.enabled && !!padlock.slotLock?.groups.includes(group as Group) && !locks[group as Group] && Object.keys(locks).length > 0;
}

function slotLocked(wearer: Character, group: string, member: number | undefined, relationship: () => Relationship): boolean {
    if (!slotHeld(wearer, group)) return false;
    if (member === wearer.MemberNumber) return true;
    const { slotLock, slotsRole, slotsMembers } = storageOf(wearer)!.padlock;
    if (slotLock!.by?.member === member || (member !== undefined && slotsMembers?.includes(member))) return false;
    return !meetsRole(slotsRole ?? DEFAULT_ANTI_DEAF_ROLE, relationship());
}

export function slotLockedFor(actor: Character, wearer: Character, group: string): boolean {
    return slotLocked(wearer, group, actor.MemberNumber, () => relationshipBetween(actor, wearer));
}

export function playerSlotLockedFor(member: number, group: string): boolean {
    return slotLocked(Player, group, member, () => relationshipWithPlayer(member));
}

export function memberHoldsKeyTo(group: Group, member: number): boolean {
    return holdsKeyAs(group, member, Player, () => relationshipWithPlayer(member));
}

export function playerOutfitLockedFor(member: number): boolean {
    return outfitLocked(Player, relationshipWithPlayer(member));
}

export function canPutPadlockOn(actor: Character, wearer: Character): boolean {
    const storage = storageOf(wearer);
    if (!storage?.padlock.enabled) return false;
    return canPutPadlock(storage.padlock.putMinimumRole, relationshipBetween(actor, wearer));
}

export function mayChangeLockedItem(wearer: Character, member: number, item: Item): boolean {
    const lock = InventoryGetLock(item);
    return !ValidationIsItemBlockedOrLimited(wearer, member, item.Asset.Group.Name, item.Asset.Name) &&
        (!lock || ValidationIsLockChangePermitted(lock, ValidationCreateDiffParams(wearer, member)));
}

export function canSetKeyHolderRoleOn(actor: Character, wearer: Character, role: KeyHolderRole): boolean {
    return canSetKeyHolderRole(role, relationshipBetween(actor, wearer));
}

export function canUseBaseLockOn(actor: Character, wearer: Character, padlockOwner: number, baseLock: BaseLock): boolean {
    if (baseLock === BaseLock.MISTRESS && actor.IsPlayer() && !InventoryAvailable(Player, BaseLock.MISTRESS, "ItemMisc")) return false;
    const context = baseLockChangeContext(actor, wearer, padlockOwner);
    return isBaseLockApplicable(baseLock, context) && canUseBaseLock(baseLock, context);
}

export function isGroupSyncedWithConfig(target: Character, group: Group, config: PadlockConfig): boolean {
    return isGroupSyncedWith(storageOf(target)?.padlock.synced, group, config);
}

function materializeSyncedConfig(group: Group): void {
    const entry = playerLocks()[group];
    const synced = findSyncedConfig(modStorage.padlock.synced, group);
    if (!entry || !synced) return;
    const next: PadlockEntry = { ...cloneDeep(synced), item: entry.item, owner: entry.owner };
    if (entry.placedAt !== undefined) next.placedAt = entry.placedAt;
    playerLocks()[group] = next;
}

export function detachFromSync(group: Group): PadlockEntry | undefined {
    materializeSyncedConfig(group);
    unsyncGroups([group]);
    return playerLocks()[group];
}

function unsyncGroups(groups: readonly Group[]): void {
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

export interface RemovalReason {
    kind: RemovalKind
    by?: number
}

export function removePadlockEntry(group: Group, reason: RemovalReason): void {
    const entry = playerLocks()[group];
    delete playerLocks()[group];
    unsyncGroups([group]);
    if (playerLockGroups().length === 0) delete modStorage.padlock.eraseAt;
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
