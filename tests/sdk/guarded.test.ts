import { beforeEach, describe, expect, it, vi } from "vitest";
import { guarded } from "@/sdk/guarded";

const game = vi.fn((text: string) => `game:${text}`);
const fail = () => {
    throw new Error("ours");
};

beforeEach(() => {
    game.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("an error in a hook", () => {
    it("lets the game run with the original arguments", () => {
        expect(guarded<typeof game>("Before", fail)(["a"], ([text]) => game(text))).toBe("game:a");
        expect(game).toHaveBeenCalledOnce();
    });

    it("keeps what the game returned, without running it twice", () => {
        const hook = guarded<typeof game>("After", (args, next) => {
            next(args);
            return fail();
        });
        expect(hook(["a"], ([text]) => game(text))).toBe("game:a");
        expect(game).toHaveBeenCalledOnce();
    });

    it("is logged once", () => {
        const hook = guarded<typeof game>("Drawing", fail);
        hook(["a"], ([text]) => game(text));
        hook(["b"], ([text]) => game(text));
        expect(console.error).toHaveBeenCalledOnce();
    });

    it("passes the game's own errors through", () => {
        const broken = vi.fn((): string => {
            throw new Error("theirs");
        });
        expect(() => guarded<typeof game>("Theirs", (args, next) => next(args))(["a"], broken)).toThrow("theirs");
        expect(broken).toHaveBeenCalledOnce();
        expect(console.error).not.toHaveBeenCalled();
    });

    it("is caught in async hooks too", async () => {
        const load = vi.fn(async () => "loaded");
        const hook = guarded<typeof load>("Async", async (args, next) => {
            await next(args);
            return fail();
        });
        await expect(hook([], load)).resolves.toBe("loaded");
        expect(load).toHaveBeenCalledOnce();
    });

    it("leaves a deliberate refusal alone", () => {
        expect(guarded<typeof game>("Refusal", () => "refused")(["a"], ([text]) => game(text))).toBe("refused");
        expect(game).not.toHaveBeenCalled();
    });
});
