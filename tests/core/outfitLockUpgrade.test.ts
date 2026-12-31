import { describe, expect, it } from "vitest";
import { moveOutfitLocks } from "@/core/outfitLockUpgrade";

const upgraded = (padlock: Record<string, unknown>) => {
    moveOutfitLocks(padlock);
    expect(JSON.stringify(padlock)).not.toContain("lockOutfit");
    return [padlock.clothChangesOff, padlock.clothesRole];
};

describe("per-padlock outfit lock of older saves", () => {
    it("becomes the general option with the tightest key role", () => {
        expect(upgraded({ locks: { ItemArms: { lockOutfit: true, minimumRole: "friend" }, ItemFeet: { lockOutfit: true, minimumRole: "family" }, ItemLegs: { minimumRole: "owner" } } }))
            .toEqual([true, "lover"]);
        expect(upgraded({ locks: { ItemArms: { lockOutfit: true } } })).toEqual([true, "public"]);
        expect(upgraded({ locks: { ItemArms: { lockOutfit: true, soleKey: true } } })).toEqual([true, "owner"]);
    });

    it("follows the synced settings, not the padlock's own", () => {
        expect(upgraded({ locks: { ItemArms: { lockOutfit: true } }, synced: [{ groupNames: ["ItemArms"] }] })).toEqual([undefined, undefined]);
        expect(upgraded({ locks: { ItemArms: {} }, synced: [{ groupNames: ["ItemArms"], lockOutfit: true, minimumRole: "lover" }] })).toEqual([true, "lover"]);
    });

    it("leaves other saves alone", () => {
        expect(upgraded({})).toEqual([undefined, undefined]);
        expect(upgraded({ clothChangesOff: true, clothesRole: "friend", profiles: [{ name: "a", lockOutfit: true }] })).toEqual([true, "friend"]);
    });
});
