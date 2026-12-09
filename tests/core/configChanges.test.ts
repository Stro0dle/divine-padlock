import { describe, expect, it } from "vitest";
import { changedConfigFields, isConfigField } from "@/core/configChanges";

describe("changedConfigFields", () => {
    it("is empty when nothing changes", () => {
        expect(changedConfigFields({ note: "a", memberNumbers: [2, 1] }, { note: "a", memberNumbers: [1, 2] })).toEqual([]);
    });

    it("treats a missing flag as off", () => {
        expect(changedConfigFields({}, { opaque: false, hideTimer: false, penaltyMinutes: 0, note: "" })).toEqual([]);
    });

    it("names every changed part once", () => {
        const before = { unlockTime: "2026-01-01T00:00:00.000Z", minimumRole: 1 as never };
        const after = { unlockTime: "2026-01-02T00:00:00.000Z", hideTimer: true, memberNumbers: [5], lockOutfit: true };
        expect(changedConfigFields(before, after)).toEqual(["timer", "keyholders", "wearer"]);
    });

    it("reads stored details back", () => {
        expect("timer,bogus,note".split(",").filter(isConfigField)).toEqual(["timer", "note"]);
    });
});
