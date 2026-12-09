import { describe, expect, it } from "vitest";
import { clampPermission, isPenaltyMinutes, penalizedUnlockTime, shiftedUnlockTime, stripProtectedAdditions } from "@/core/timerRules";

const NOW = Date.UTC(2026, 11, 9, 12);
const H = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();

describe("penalizedUnlockTime", () => {
    it("adds the penalty to a running timer", () => {
        expect(penalizedUnlockTime(iso(NOW + H), 30, NOW)).toBe(iso(NOW + H + 30 * 60_000));
    });
    it("never creates a timer or revives one that ran out", () => {
        expect(penalizedUnlockTime(undefined, 30, NOW)).toBeNull();
        expect(penalizedUnlockTime(iso(NOW - 1), 30, NOW)).toBeNull();
        expect(penalizedUnlockTime(iso(NOW + H), 0, NOW)).toBeNull();
        expect(penalizedUnlockTime("garbage", 30, NOW)).toBeNull();
    });
});

describe("shiftedUnlockTime", () => {
    it("adds and removes time on a running timer", () => {
        expect(shiftedUnlockTime(iso(NOW + 2 * H), H, NOW)).toBe(iso(NOW + 3 * H));
        expect(shiftedUnlockTime(iso(NOW + 2 * H), -H, NOW)).toBe(iso(NOW + H));
    });
    it("starts a timer from now, keeps none when removing from none", () => {
        expect(shiftedUnlockTime(undefined, H, NOW)).toBe(iso(NOW + H));
        expect(shiftedUnlockTime("", -H, NOW)).toBe("");
    });
    it("restarts an expired timer from now and never goes before now", () => {
        expect(shiftedUnlockTime(iso(NOW - 5 * H), H, NOW)).toBe(iso(NOW + H));
        expect(shiftedUnlockTime(iso(NOW + H), -24 * H, NOW)).toBe(iso(NOW));
    });
});

describe("isPenaltyMinutes", () => {
    it("accepts the offered choices only", () => {
        expect(isPenaltyMinutes(30)).toBe(true);
        expect(isPenaltyMinutes(0)).toBe(true);
        expect(isPenaltyMinutes(31)).toBe(false);
        expect(isPenaltyMinutes("30")).toBe(false);
    });
});

describe("clampPermission", () => {
    it("refuses a stricter level in strict mode only", () => {
        expect(clampPermission(3, 1, true)).toEqual({ level: 1, refused: true });
        expect(clampPermission(0, 1, true)).toEqual({ level: 0, refused: false });
        expect(clampPermission(3, 1, false)).toEqual({ level: 3, refused: false });
    });
});

describe("stripProtectedAdditions", () => {
    it("removes protected members newly added, keeps those already listed", () => {
        const result = stripProtectedAdditions([5, 7, 9], [5], new Set([5, 7]));
        expect(result).toEqual({ list: [5, 9], removed: [7] });
    });
    it("changes nothing without protected additions", () => {
        expect(stripProtectedAdditions([1, 2], [1], new Set([7]))).toEqual({ list: [1, 2], removed: [] });
    });
});
