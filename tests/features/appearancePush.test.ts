import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/sdk/mod", () => ({ hook: vi.fn(), HookPriority: {} }));
vi.mock("@/features/padlock/guards", () => ({ runInternal: (fn: () => unknown) => fn(), suppressSelfSync: vi.fn() }));
vi.mock("@/features/padlock/registry", () => ({}));
vi.mock("@/features/padlock/relations", () => ({}));

const { scheduleAppearancePush } = await import("@/features/padlock/lockItem");

describe("appearance push", () => {
    const player = {};
    const whole = vi.fn();
    const item = vi.fn();
    const save = vi.fn();
    beforeEach(() => {
        vi.useFakeTimers();
        for (const spy of [whole, item, save]) spy.mockClear();
        Object.assign(globalThis, {
            Player: player,
            ServerPlayerIsInChatRoom: () => true,
            ChatRoomCharacterUpdate: whole,
            ChatRoomCharacterItemUpdate: item,
            ServerPlayerAppearanceSync: save
        });
    });
    afterEach(() => vi.useRealTimers());

    it("sends only the repaired items, never the clothes someone may be changing", () => {
        scheduleAppearancePush(350, ["ItemArms"]);
        scheduleAppearancePush(350, ["ItemFeet", "ItemArms"]);
        vi.advanceTimersByTime(350);
        expect(item.mock.calls).toEqual([[player, "ItemArms"], [player, "ItemFeet"]]);
        expect(save).toHaveBeenCalledOnce();
        expect(whole).not.toHaveBeenCalled();
    });

    it("sends the whole look once when asked, then starts over", () => {
        scheduleAppearancePush(350, ["ItemArms"]);
        scheduleAppearancePush(350, "all");
        vi.advanceTimersByTime(350);
        expect(whole).toHaveBeenCalledOnce();
        expect(item).not.toHaveBeenCalled();
        scheduleAppearancePush(350, ["ItemFeet"]);
        vi.advanceTimersByTime(350);
        expect(whole).toHaveBeenCalledOnce();
        expect(item.mock.calls).toEqual([[player, "ItemFeet"]]);
    });
});
