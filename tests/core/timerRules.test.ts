import { describe, expect, it } from "vitest";
import { isPenaltyMinutes, parsePenaltyInput, penalizedUnlockTime, shiftedUnlockTime, pauseOfflineTimers, selfTimerAllowed } from "@/core/timerRules";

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

describe("pauseOfflineTimers", () => {
    const at = (iso: string) => new Date(iso).getTime();
    const config = (unlockTime: string, onlineTimer = true) => ({ unlockTime, onlineTimer });

    it("pushes back running online-only timers by the time offline", () => {
        const configs = [config("2026-01-01T12:00:00.000Z"), config("2026-01-01T12:00:00.000Z", false)];
        const gap = pauseOfflineTimers(configs, at("2026-01-01T10:00:00.000Z"), at("2026-01-01T13:00:00.000Z"));
        expect(gap).toBe(3 * 3_600_000);
        expect(configs[0].unlockTime).toBe("2026-01-01T15:00:00.000Z");
        expect(configs[1].unlockTime).toBe("2026-01-01T12:00:00.000Z");
    });

    it("ignores short gaps, unknown last time and timers already over", () => {
        const now = at("2026-01-01T13:00:00.000Z");
        expect(pauseOfflineTimers([config("2026-01-01T14:00:00.000Z")], now - 60_000, now)).toBe(0);
        expect(pauseOfflineTimers([config("2026-01-01T14:00:00.000Z")], undefined, now)).toBe(0);
        expect(pauseOfflineTimers([config("2026-01-01T09:00:00.000Z")], at("2026-01-01T10:00:00.000Z"), now)).toBe(0);
    });
});

describe("selfTimerAllowed", () => {
    const now = Date.parse("2026-06-01T12:00:00.000Z");
    it("refuses an end now or in the past", () => {
        expect(selfTimerAllowed("2026-06-01T12:00:00.000Z", now)).toBe(false);
        expect(selfTimerAllowed("2026-06-01T11:00:00.000Z", now)).toBe(false);
    });
    it("accepts a future end or no timer", () => {
        expect(selfTimerAllowed("2026-06-01T13:00:00.000Z", now)).toBe(true);
        expect(selfTimerAllowed("", now)).toBe(true);
    });
    it("fails closed without a trusted time", () => {
        expect(selfTimerAllowed("2099-01-01T00:00:00.000Z", null)).toBe(false);
    });
});
