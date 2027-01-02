import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/sdk/messaging", () => ({ sendAction: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ nickname: () => "Tester" }));

const { announce, announceOnce, repeated } = await import("@/features/padlock/announce");
const { sendAction } = await import("@/sdk/messaging");

const escape = (times: number, minutes: number) => `escape +${minutes}${repeated(times)}`;

describe("announce", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.mocked(sendAction).mockClear();
    });
    afterEach(() => {
        vi.runAllTimers();
        vi.useRealTimers();
    });

    it("sends the first line at once and sums the repeats", () => {
        announce("escape", escape, 10);
        announce("escape", escape, 10);
        announce("escape", escape, 10);
        expect(vi.mocked(sendAction).mock.calls).toEqual([["escape +10"]]);
        vi.advanceTimersByTime(10_000);
        expect(vi.mocked(sendAction).mock.calls).toEqual([["escape +10"], ["escape +20 (×2)"]]);
    });

    it("sends at most one line per window while repeats go on", () => {
        for (let second = 0; second < 30; second++) {
            announce("spam", () => "spam");
            vi.advanceTimersByTime(1_000);
        }
        expect(vi.mocked(sendAction).mock.calls.length).toBeLessThanOrEqual(4);
    });

    it("keeps different keys apart", () => {
        announce("a", () => "a");
        announce("b", () => "b");
        expect(vi.mocked(sendAction).mock.calls).toEqual([["a"], ["b"]]);
    });

    it("says the same text once in two minutes", () => {
        announceOnce("once");
        vi.advanceTimersByTime(60_000);
        announceOnce("once");
        announceOnce("other");
        expect(vi.mocked(sendAction).mock.calls).toEqual([["once"], ["other"]]);
        vi.advanceTimersByTime(60_000);
        announceOnce("once");
        expect(sendAction).toHaveBeenCalledTimes(3);
    });
});
