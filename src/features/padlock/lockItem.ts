/**
 * Low-level operations on worn items: applying the BC base lock under a Divine Lockpadlock,
 * rebuilding a saved item, and pushing appearance changes.
 */
import { cloneDeep } from "lodash-es";
import { COMPARED_ITEM_PROPERTIES } from "@/config";
import { BaseLock, resolveSafeBaseLock } from "@/core/roles";
import type { SavedItem } from "@/core/types";
import { debounce } from "@/utils/hooks";
import { runInternal, suppressSelfSync } from "./guards";
import { mark } from "./marker";
import { getPadlockSettings, getSavedItemData, playerLocks, unsyncGroups } from "./registry";
import { effectiveLockMemberNumber, wearerLockState } from "./relations";
import { logger } from "@/sdk/log";

type Group = AssetGroupItemName;

function writeLockProperties(item: Item, baseLock: BaseLock, lockMemberNumber: number): void {
    mark(item);
    const property = item.Property!;
    property.LockedBy = baseLock as AssetLockType;
    property.LockMemberNumber = lockMemberNumber;
    property.Effect = [...new Set([...(property.Effect ?? []), "Lock" as EffectName])];
}

/**
 * Applies the (safe) base lock to `item` and lets BC validate it. If BC rejects the base lock,
 * falls back to the exclusive padlock and records that in storage. Returns the applied lock.
 */
export function ensureValidatedLock(item: Item, group: Group, owner: number, requested?: BaseLock): BaseLock {
    let baseLock = resolveSafeBaseLock(requested, wearerLockState(Player));
    writeLockProperties(item, baseLock, effectiveLockMemberNumber(Player, owner, baseLock));
    ValidationSanitizeLock(Player, item);

    if (item.Property?.LockedBy !== baseLock) {
        logger.warn(`${baseLock} was rejected by BC on ${group}, falling back to ExclusivePadlock`);
        baseLock = BaseLock.EXCLUSIVE;
        const entry = playerLocks()[group];
        if (entry) entry.baseLock = baseLock;
        unsyncGroups([group]);
        writeLockProperties(item, baseLock, owner);
        ValidationSanitizeLock(Player, item);
    }
    mark(item);
    return baseLock;
}

/**
 * Re-applies the effective base lock of a padlock (after a sync / base lock change).
 * Returns whether the item or the storage changed.
 */
export function applyEffectiveBaseLock(group: Group): boolean {
    const item = InventoryGet(Player, group);
    const settings = getPadlockSettings(Player, group);
    const entry = playerLocks()[group];
    if (!item || !settings || !entry || item.Asset.Name !== settings.item.name) return false;

    mark(item);
    const baseLock = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
    const lockMemberNumber = effectiveLockMemberNumber(Player, settings.owner, baseLock);
    let changed = false;
    if (settings.baseLock && baseLock !== settings.baseLock) {
        entry.baseLock = baseLock;
        unsyncGroups([group]);
        changed = true;
    }
    if (item.Property?.LockedBy !== baseLock || item.Property?.LockMemberNumber !== lockMemberNumber) {
        entry.baseLock = ensureValidatedLock(item, group, settings.owner, baseLock);
        entry.item = getSavedItemData(item);
        changed = true;
    }
    return changed;
}

/** Rebuilds a fresh item from saved data (or `null` if the asset no longer exists). */
export function buildRestoredItem(group: Group, saved: SavedItem): Item | null {
    const item = ServerBundledItemToAppearanceItem(Player.AssetFamily, {
        Name: saved.name,
        Group: group,
        Color: cloneDeep(saved.color),
        Craft: saved.craft ? (cloneDeep(saved.craft) as CraftingItem) : undefined,
        Property: saved.property ? cloneDeep(saved.property) : undefined
    } as ItemBundle);
    if (!item || item.Asset?.Name !== saved.name) return null;
    item.Property ??= {};
    return item;
}

/** Copies restored properties onto the worn item, removing compared properties the source lacks. */
export function copyRestoredProperties(target: Item, source: Item): void {
    target.Property ??= {};
    const sourceProps = (source.Property ?? {}) as Record<string, unknown>;
    const targetProps = target.Property as Record<string, unknown>;
    for (const [key, value] of Object.entries(sourceProps)) {
        if (value !== undefined) targetProps[key] = cloneDeep(value);
    }
    for (const key of COMPARED_ITEM_PROPERTIES) {
        if (sourceProps[key] === undefined) delete targetProps[key];
    }
}

export function removeGroupFromAppearance(group: Group): void {
    for (let i = Player.Appearance.length - 1; i >= 0; i--) {
        if (Player.Appearance[i]?.Asset?.Group?.Name === group) Player.Appearance.splice(i, 1);
    }
}

/** Debounced push of the player's appearance to the room / server. */
const appearancePush = debounce(() => {
    suppressSelfSync();
    runInternal(() => {
        if (ServerPlayerIsInChatRoom()) ChatRoomCharacterUpdate(Player);
        else ServerPlayerAppearanceSync();
    });
}, 800);

export function scheduleAppearancePush(delayMs?: number): void {
    appearancePush.schedule(delayMs);
}
