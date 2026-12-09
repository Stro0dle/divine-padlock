/** Marks a BC base lock as a Divine Padlock; kept in bundles by the ItemProperties hooks in `integration.ts`. */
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

/** Base locks Divine Padlock disguises itself as. */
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
