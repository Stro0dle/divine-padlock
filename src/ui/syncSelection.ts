/** `synced`: already matches the source. `limited`: no key, or a role / base lock we may not set. */
export type ZoneStatus = "available" | "synced" | "limited";

export interface SyncZone<G> {
    group: G
    status: ZoneStatus
}

export const isSelectable = (status: ZoneStatus): boolean => status !== "limited";

export class SyncSelection<G> {
    private readonly selected = new Set<G>();

    public has(group: G): boolean {
        return this.selected.has(group);
    }

    public get size(): number {
        return this.selected.size;
    }

    public values(): G[] {
        return [...this.selected];
    }

    /** Limited zones are never selected. Returns whether it is now selected. */
    public toggle(zone: SyncZone<G>): boolean {
        if (this.selected.has(zone.group)) {
            this.selected.delete(zone.group);
            return false;
        }
        if (!isSelectable(zone.status)) return false;
        this.selected.add(zone.group);
        return true;
    }

    public selectAll(zones: readonly SyncZone<G>[]): void {
        for (const zone of zones) if (zone.status === "available") this.selected.add(zone.group);
    }

    public clear(): void {
        this.selected.clear();
    }

    /** Drops zones that are gone or no longer selectable. */
    public retain(zones: readonly SyncZone<G>[]): void {
        const allowed = new Set(zones.filter((zone) => isSelectable(zone.status)).map((zone) => zone.group));
        for (const group of this.selected) if (!allowed.has(group)) this.selected.delete(group);
    }
}

export function zoneClassNames(status: ZoneStatus, selected: boolean, current: boolean): string[] {
    const names = ["up-zone"];
    if (status === "limited") names.push("up-zone--limited");
    else if (status === "synced") names.push("up-zone--synced");
    // Last, so no other state hides it.
    if (selected) names.push("up-zone--selected");
    if (current) names.push("up-zone--current");
    return names;
}
