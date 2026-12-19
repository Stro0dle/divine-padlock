import { describe, expect, it } from "vitest";
import { SyncSelection, zoneClassNames, type SyncZone } from "@/ui/components/syncSelection";

const zones: SyncZone<string>[] = [
    { group: "ItemArms", status: "available" },
    { group: "ItemLegs", status: "synced" },
    { group: "ItemNeck", status: "limited" }
];

describe("SyncSelection", () => {
    it("toggles zones that can be synced, already synced ones included", () => {
        const selection = new SyncSelection<string>();
        expect(selection.toggle(zones[0])).toBe(true);
        expect(selection.toggle(zones[1])).toBe(true);
        expect(selection.values()).toEqual(["ItemArms", "ItemLegs"]);
        expect(selection.toggle(zones[0])).toBe(false);
        expect(selection.values()).toEqual(["ItemLegs"]);
    });

    it("never selects a zone that cannot be synced", () => {
        const selection = new SyncSelection<string>();
        expect(selection.toggle(zones[2])).toBe(false);
        expect(selection.size).toBe(0);
    });

    it("select all takes only zones that still differ from the source", () => {
        const selection = new SyncSelection<string>();
        selection.selectAll(zones);
        expect(selection.values()).toEqual(["ItemArms"]);
        selection.clear();
        expect(selection.size).toBe(0);
    });

    it("drops zones that become unsyncable or disappear when the source changes", () => {
        const selection = new SyncSelection<string>();
        selection.toggle(zones[0]);
        selection.toggle(zones[1]);
        selection.retain([{ group: "ItemArms", status: "limited" }, { group: "ItemLegs", status: "available" }]);
        expect(selection.values()).toEqual(["ItemLegs"]);
        selection.retain([]);
        expect(selection.size).toBe(0);
    });
});

describe("zoneClassNames", () => {
    it("keeps the selection visible on top of the zone's status", () => {
        expect(zoneClassNames("synced", true, false)).toEqual(["up-zone", "up-zone--synced", "up-zone--selected"]);
        expect(zoneClassNames("available", false, true)).toEqual(["up-zone", "up-zone--current"]);
        expect(zoneClassNames("limited", false, false)).toEqual(["up-zone", "up-zone--limited"]);
    });
});
