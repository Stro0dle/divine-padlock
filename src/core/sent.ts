export type SentItem = { Group?: unknown; Name?: unknown; Property?: { LockedBy?: unknown } | null } | null | undefined;

export function sentOpens(items: readonly SentItem[], group: string, itemName: string, lock: string, only?: string): boolean {
    if (only !== undefined && group !== only) return false;
    const item = items.find((entry) => entry?.Group === group);
    return !item || item.Name !== itemName || item.Property?.LockedBy !== lock;
}
