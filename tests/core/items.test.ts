import { describe, expect, it } from "vitest";
import { changedGroups, colorsEqual, comparablePropertiesEqual, craftsEqual, normalizeProperties, pickProperties, withGroupsFrom } from "@/core/items";

describe("pickProperties", () => {
    it("keeps only the requested own keys", () => {
        expect(pickProperties({ a: 1, b: 2, c: undefined }, ["a", "c", "z"])).toEqual({ a: 1, c: undefined });
        expect(pickProperties(null, ["a"])).toEqual({});
    });
});

describe("normalizeProperties", () => {
    it("sorts and deduplicates Effect and drops undefined values", () => {
        expect(normalizeProperties({ Effect: ["Lock", "Block", "Lock"], X: undefined })).toEqual({ Effect: ["Block", "Lock"] });
    });

    it("drops undefined TypeRecord entries", () => {
        expect(normalizeProperties({ TypeRecord: { a: 1, b: undefined } })).toEqual({ TypeRecord: { a: 1 } });
    });
});

describe("comparablePropertiesEqual", () => {
    it("ignores properties that are not compared", () => {
        expect(comparablePropertiesEqual({ TypeRecord: { a: 1 }, Effect: ["Lock"] }, { TypeRecord: { a: 1 } })).toBe(true);
    });

    it("detects changed compared properties", () => {
        expect(comparablePropertiesEqual({ TypeRecord: { a: 1 } }, { TypeRecord: { a: 2 } })).toBe(false);
        expect(comparablePropertiesEqual({ ShockLevel: 1 }, {})).toBe(false);
    });

    it("treats a missing key and an undefined key the same", () => {
        expect(comparablePropertiesEqual({ ShockLevel: undefined }, {})).toBe(true);
    });

    it("ignores settings that change on their own (vibrator speed, inflation)", () => {
        expect(comparablePropertiesEqual({ TypeRecord: { v: 1 }, Intensity: 3, InflateLevel: 4 }, { TypeRecord: { v: 1 }, Intensity: 0 })).toBe(true);
    });
});
describe("craftsEqual", () => {
    it("uses defaults for missing fields and ignores uncompared fields", () => {
        expect(craftsEqual({ Name: "", Description: "", Effects: {}, Private: false }, { Item: "X" })).toBe(true);
        expect(craftsEqual(undefined, undefined)).toBe(true);
        expect(craftsEqual({ Name: "A" }, { Name: "B" })).toBe(false);
        expect(craftsEqual({ Name: "A" }, undefined)).toBe(false);
    });
});

describe("colorsEqual", () => {
    it("treats every flavour of default colour as equal", () => {
        expect(colorsEqual(undefined, "Default")).toBe(true);
        expect(colorsEqual(["Default", "Default"], undefined)).toBe(true);
        expect(colorsEqual(["#fff"], ["#fff"])).toBe(true);
        expect(colorsEqual(["#fff"], ["#000"])).toBe(false);
    });
});

describe("changedGroups", () => {
    const gag = { Group: "ItemMouth", Name: "BallGag", Color: ["Default"], Property: { Effect: ["GagLight"], Text: "" } };

    it("ignores harmless differences", () => {
        const same = { Group: "ItemMouth", Name: "BallGag", Color: "Default", Property: { Text: "", Effect: ["GagLight", "GagLight"], Hide: [] } };
        expect(changedGroups([gag], [same])).toEqual([]);
    });

    it("finds added, removed and changed items", () => {
        const hat = { Group: "Hat", Name: "Beret" };
        const red = { ...gag, Color: ["#FF0000"] };
        expect(changedGroups([gag], [red, hat]).sort()).toEqual(["Hat", "ItemMouth"]);
        expect(changedGroups([gag, hat], [gag])).toEqual(["Hat"]);
    });
});

describe("withGroupsFrom", () => {
    const shirt = { Group: "Cloth", Name: "Shirt" };
    const gag = { Group: "ItemMouth", Name: "BallGag" };
    const cuffs = { Group: "ItemArms", Name: "Cuffs" };
    const rope = { Group: "ItemArms", Name: "Rope" };

    it("takes only the given groups, keeps the rest as it is now", () => {
        const now = [shirt, gag, cuffs];
        const sent = [rope];
        expect(withGroupsFrom(now, sent, ["ItemArms"])).toEqual([shirt, gag, rope]);
    });

    it("empties a given group missing from the incoming list", () => {
        expect(withGroupsFrom([shirt, gag], [shirt], ["ItemMouth"])).toEqual([shirt]);
    });
});
