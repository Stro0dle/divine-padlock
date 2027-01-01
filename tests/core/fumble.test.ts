import { describe, expect, it } from "vitest";
import { fumbles, mustWaitAfterFumble } from "@/core/fumble";

const BAD_LUCK = 0;
const GOOD_LUCK = 0.99;
const STEP = 11_000;

describe("typing a combination with tied hands", () => {
    it("never works the first time, then depends on luck", () => {
        expect(fumbles("lucky", 0, GOOD_LUCK)).toBe(true);
        expect(fumbles("lucky", STEP, GOOD_LUCK)).toBe(false);
    });

    it("always works the fourth time", () => {
        expect([0, 1, 2, 3].map((n) => fumbles("unlucky", n * STEP, BAD_LUCK))).toEqual([true, true, true, false]);
    });

    it("starts over after a success or a long break", () => {
        fumbles("again", 0, GOOD_LUCK);
        fumbles("again", STEP, GOOD_LUCK);
        expect(fumbles("again", 2 * STEP, GOOD_LUCK)).toBe(true);
        expect(fumbles("again", 60 * 60_000, GOOD_LUCK)).toBe(true);
    });

    it("asks to wait a few seconds, for that padlock only", () => {
        fumbles("slow", 0, BAD_LUCK);
        expect(mustWaitAfterFumble("slow", 9_000)).toBe(true);
        expect(mustWaitAfterFumble("other", 9_000)).toBe(false);
        expect(mustWaitAfterFumble("slow", STEP)).toBe(false);
    });
});
