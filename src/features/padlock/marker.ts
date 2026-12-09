/**
 * The item-level marker telling that a BC base lock is in fact a Divine Lockpadlock.
 * It travels with appearance bundles thanks to the ItemProperties hooks (see `integration.ts`).
 */
import { BaseLock, isBaseLock } from "@/core/roles";

export function isMarked(item: Item | null | undefined): boolean {
    return item?.Property?.UltimatePadlock === true;
}

export function mark(item: Item): void {
    item.Property ??= {};
    item.Property.UltimatePadlock = true;
}

export function unmark(item: Item | null | undefined): void {
    if (item?.Property) delete item.Property.UltimatePadlock;
}

/** Whether the item is locked with one of the base locks Divine Lockpadlock disguises itself as. */
export function hasBaseLock(item: Item | null | undefined): boolean {
    return isBaseLock(item?.Property?.LockedBy);
}

export function lockedBy(item: Item | null | undefined): BaseLock | undefined {
    const value = item?.Property?.LockedBy;
    return isBaseLock(value) ? value : undefined;
}

export function groupOf(item: Item): AssetGroupItemName {
    return item.Asset.Group.Name as AssetGroupItemName;
}
