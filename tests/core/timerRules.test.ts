import { describe, expect, it } from "vitest";
import { isPenaltyMinutes, parsePenaltyInput, penalizedUnlockTime, shiftedUnlockTime } from "@/core/timerRules";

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
    it("accepts whole minutes from 0 to 30 days", () => {
        expect(isPenaltyMinutes(30)).toBe(true);
        expect(isPenaltyMinutes(0)).toBe(true);
        expect(isPenaltyMinutes(31)).toBe(true);
        expect(isPenaltyMinutes(43200)).toBe(true);
        expect(isPenaltyMinutes(43201)).toBe(false);
        expect(isPenaltyMinutes(-5)).toBe(false);
        expect(isPenaltyMinutes(1.5)).toBe(false);
        expect(isPenaltyMinutes("30")).toBe(false);
    });
});

describe("parsePenaltyInput", () => {
    it("reads minutes, hours and days", () => {
        expect(parsePenaltyInput("45")).toBe(45);
        expect(parsePenaltyInput("45 min")).toBe(45);
        expect(parsePenaltyInput("2h")).toBe(120);
        expect(parsePenaltyInput("1,5 h")).toBe(90);
        expect(parsePenaltyInput("3d")).toBe(4320);
        expect(parsePenaltyInput("2 jours")).toBe(2880);
        expect(parsePenaltyInput("3天")).toBe(4320);
        expect(parsePenaltyInput("2小时")).toBe(120);
        expect(parsePenaltyInput("2 days")).toBe(2880);
    });

    it("refuses nonsense, zero and more than 30 days", () => {
        expect(parsePenaltyInput("")).toBeNull();
        expect(parsePenaltyInput("abc")).toBeNull();
        expect(parsePenaltyInput("0")).toBeNull();
        expect(parsePenaltyInput("31d")).toBeNull();
        expect(parsePenaltyInput("-5")).toBeNull();
    });
});
