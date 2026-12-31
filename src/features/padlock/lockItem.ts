import { cloneDeep } from "lodash-es";
import { COMPARED_ITEM_PROPERTIES } from "@/config";
import { BaseLock, resolveSafeBaseLock } from "@/core/roles";
import type { SavedItem } from "@/core/types";
import { debounce } from "@/sdk/hooks";
import { runInternal, suppressSelfSync } from "./guards";
import { mark } from "./marker";
import { detachFromSync, getPadlockSettings, getSavedItemData, playerLocks } from "./registry";
import { effectiveLockMemberNumber, wearerLockState, wornLockOn } from "./relations";
import { logger } from "@/sdk/log";

type Group = AssetGroupItemName;

function writeLockProperties(item: Item, baseLock: BaseLock, lockMemberNumber: number): void {
    mark(item);
    const property = item.Property!;
    property.LockedBy = baseLock as AssetLockType;
    property.LockMemberNumber = lockMemberNumber;
    property.Effect = [...new Set([...(property.Effect ?? []), "Lock" as EffectName])];
}

export function ensureValidatedLock(item: Item, group: Group, owner: number, requested?: BaseLock): BaseLock {
    let baseLock = resolveSafeBaseLock(requested, wearerLockState(Player));
    const worn = wornLockOn(Player, baseLock);
    writeLockProperties(item, worn, effectiveLockMemberNumber(Player, owner, worn));
    ValidationSanitizeLock(Player, item);

    if (item.Property?.LockedBy !== worn) {
        logger.warn(`${worn} was rejected by BC on ${group}, falling back to ExclusivePadlock`);
        baseLock = BaseLock.EXCLUSIVE;
        const entry = detachFromSync(group);
        if (entry) entry.baseLock = baseLock;
        writeLockProperties(item, baseLock, owner);
        ValidationSanitizeLock(Player, item);
    }
    mark(item);
    return baseLock;
}

export function applyEffectiveBaseLock(group: Group): boolean {
    const item = InventoryGet(Player, group);
    const settings = getPadlockSettings(Player, group);
    if (!item || !settings || !playerLocks()[group] || item.Asset.Name !== settings.item.name) return false;

    mark(item);
    const baseLock = resolveSafeBaseLock(settings.baseLock, wearerLockState(Player));
    const worn = wornLockOn(Player, baseLock);
    const lockMemberNumber = effectiveLockMemberNumber(Player, settings.owner, worn);
    let changed = false;
    if (settings.baseLock && baseLock !== settings.baseLock) {
        const entry = detachFromSync(group);
        if (entry) entry.baseLock = baseLock;
        changed = true;
    }
    if (item.Property?.LockedBy !== worn || item.Property?.LockMemberNumber !== lockMemberNumber) {
        const validated = ensureValidatedLock(item, group, settings.owner, baseLock);
        const entry = playerLocks()[group];
        if (entry) {
            entry.baseLock = validated;
            entry.item = getSavedItemData(item);
        }
        changed = true;
    }
    return changed;
}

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

const changedGroups = new Set<Group>();
let wholeLook = false;

const appearancePush = debounce(() => {
    const groups = [...changedGroups];
    const whole = wholeLook;
    changedGroups.clear();
    wholeLook = false;
    suppressSelfSync();
    runInternal(() => {
        if (whole && ServerPlayerIsInChatRoom()) return ChatRoomCharacterUpdate(Player);
        for (const group of groups) ChatRoomCharacterItemUpdate(Player, group);
        ServerPlayerAppearanceSync();
    });
}, 800);

// A whole look overwrites what others changed on the wearer meanwhile: send only the changed groups when they are known.
export function scheduleAppearancePush(delayMs: number, groups: readonly Group[] | "all"): void {
    if (groups === "all") wholeLook = true;
    else for (const group of groups) changedGroups.add(group);
    appearancePush.schedule(delayMs);
}
