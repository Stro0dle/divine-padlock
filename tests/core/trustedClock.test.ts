import { describe, expect, it } from "vitest";
import { TrustedClock } from "@/core/trustedClock";

describe("TrustedClock", () => {
    it("is unknown until it gets a server time", () => {
        const clock = new TrustedClock(() => 0);
        expect(clock.synced).toBe(false);
        expect(clock.now()).toBeNull();
        expect(clock.clockDrift(123)).toBeNull();
    });

    it("advances with the monotonic clock, not the system clock", () => {
        let monotonic = 1_000;
        const clock = new TrustedClock(() => monotonic);
        expect(clock.sample(5_000_000)).toBe(true);
        monotonic += 2_500;
        expect(clock.now()).toBe(5_002_500);
    });

    it("re-anchors on every server time and ignores invalid samples", () => {
        let monotonic = 0;
        const clock = new TrustedClock(() => monotonic);
        clock.sample(1_000);
        monotonic = 100;
        clock.sample(9_000);
        monotonic = 150;
        expect(clock.now()).toBe(9_050);
        expect(clock.sample("nope")).toBe(false);
        expect(clock.sample(-5)).toBe(false);
        expect(clock.sample(Number.NaN)).toBe(false);
        expect(clock.now()).toBe(9_050);
    });

    it("measures how far the computer clock moved", () => {
        let monotonic = 0;
        const clock = new TrustedClock(() => monotonic);
        clock.sample(10_000);
        expect(clock.clockDrift(10_500)).toBe(0); // first reference: local is 500 ms ahead
        monotonic = 1_000;
        expect(clock.clockDrift(11_500)).toBe(0); // both advanced together
        expect(clock.clockDrift(11_500 + 3_600_000)).toBe(3_600_000); // date pushed one hour ahead
        clock.resetDrift();
        expect(clock.clockDrift(0)).toBe(0);
    });
});
