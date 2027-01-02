import { describe, expect, it } from "vitest";
import { sanitizeTimer, timerEnd, timerOnlyLoosens, isPenaltyMinutes, parsePenaltyInput, penalizedUnlockTime, shiftedUnlockTime, pauseOfflineTimers } from "@/core/timerRules";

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

describe("timerEnd", () => {
    const at = (iso: string) => new Date(iso).getTime();
    const [early, late] = ["2026-01-02T00:00:00.000Z", "2026-01-08T00:00:00.000Z"];

    it("opens at the first timer, or at the last one when both must end", () => {
        for (const [unlockTime, realTime] of [[early, late], [late, early]]) {
            expect(timerEnd({ unlockTime, realTime, onlineTimer: true })).toBe(at(early));
            expect(timerEnd({ unlockTime, realTime, onlineTimer: true, bothTimers: true })).toBe(at(late));
        }
    });

    it("only counts the second timer next to an online one", () => {
        expect(timerEnd({ unlockTime: late, realTime: early })).toBe(at(late));
        expect(timerEnd({ realTime: early })).toBeNull();
        expect(timerEnd({ realTime: early, onlineTimer: true, bothTimers: true })).toBe(at(early));
        expect(timerEnd({})).toBeNull();
    });

    it("pauses only the online timer while offline", () => {
        const config = { unlockTime: early, realTime: late, onlineTimer: true, bothTimers: true };
        pauseOfflineTimers([config], at("2026-01-01T00:00:00.000Z"), at("2026-01-03T00:00:00.000Z"));
        expect(config).toMatchObject({ unlockTime: "2026-01-04T00:00:00.000Z", realTime: late });
    });
});

describe("sanitizeTimer", () => {
    const time = "2026-01-02T00:00:00.000Z";

    it("keeps valid fields only, and nothing without an end", () => {
        expect(sanitizeTimer({ unlockTime: time, onlineTimer: true, hideTimer: 1, realTime: "x" })).toEqual({ unlockTime: time, onlineTimer: true });
        expect(sanitizeTimer({ unlockTime: "", removeOnTimer: true })).toEqual({});
        expect(sanitizeTimer({ realTime: time })).toEqual({});
    });
});

describe("timerOnlyLoosens", () => {
    const [early, late] = ["2026-01-02T00:00:00.000Z", "2026-01-08T00:00:00.000Z"];

    it.each([
        ["a first timer", {}, { unlockTime: late, onlineTimer: true }, true],
        ["an earlier end", { unlockTime: late }, { unlockTime: early }, true],
        ["a later end", { unlockTime: early }, { unlockTime: late }, false],
        ["no end", { unlockTime: early }, {}, false],
        ["online only", { unlockTime: late }, { unlockTime: early, onlineTimer: true }, false],
        ["a hidden end", { unlockTime: early }, { unlockTime: early, hideTimer: true }, false],
        ["waiting for both", { unlockTime: early, realTime: late, onlineTimer: true }, { unlockTime: early, realTime: late, onlineTimer: true, bothTimers: true }, false],
        ["losing the real time", { unlockTime: early, realTime: late, onlineTimer: true }, { unlockTime: early, onlineTimer: true }, false]
    ])("%s", (_, old, next, loosens) => {
        expect(timerOnlyLoosens(old, next)).toBe(loosens);
    });
});
