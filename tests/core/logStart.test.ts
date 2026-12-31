import { describe, expect, it } from "vitest";
import { LIMITS } from "@/config";
import { erasedSince, logStart, type PadlockEvent } from "@/core/eventLog";

const event = (t: number): PadlockEvent => ({ t, kind: "locked", group: "ItemArms" });
const SEEN = 1_000_000;

describe("a log that started over", () => {
    it("shows an erase when empty or begun after the padlock was seen", () => {
        expect(erasedSince(logStart([]), SEEN)).toBe(true);
        expect(erasedSince(logStart([event(SEEN + 500_000)]), SEEN)).toBe(true);
    });

    it("shows nothing when older than the padlock, or full", () => {
        expect(erasedSince(logStart([event(SEEN - 1)]), SEEN)).toBe(false);
        expect(erasedSince(logStart(Array.from({ length: LIMITS.eventLogMax }, () => event(SEEN + 500_000))), SEEN)).toBe(false);
    });
});
