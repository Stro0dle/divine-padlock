import { describe, expect, it } from "vitest";
import { isNewer, knowsFeature } from "@/core/featureVersions";

describe("features other versions know", () => {
    it("compares versions, dev builds included", () => {
        expect(isNewer("1.31.0", "1.30.0")).toBe(true);
        expect(isNewer("1.31.0", "1.31.0-dev")).toBe(false);
        expect(isNewer("1.9.0", "1.31.0")).toBe(false);
        expect(isNewer("1.31.0", "")).toBe(true);
    });

    it("refuses new features on older versions only", () => {
        for (const feature of ["slots", "interactions", "friends", "clothesRole", "afcLoversLock"] as const) {
            expect(knowsFeature("1.30.0", feature)).toBe(false);
            expect(knowsFeature("1.31.0-dev", feature)).toBe(true);
            expect(knowsFeature("1.32.0", feature)).toBe(true);
        }
        expect(knowsFeature("1.30.0", "removal")).toBe(true);
        expect(knowsFeature("1.30.0", "changesRole")).toBe(true);
    });
});
