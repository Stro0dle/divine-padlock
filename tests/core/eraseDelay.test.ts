import { describe, expect, it } from "vitest";
import { ERASE_WINDOW_MS, eraseDelayDays, eraseReadyAt, eraseStep } from "@/core/eraseDelay";
import { recoverSave } from "@/core/saveBackup";

describe("erase delay", () => {
    it.each([
        [false, true, 3, 0],
        [true, false, 0, 0],
        [true, false, 1, 0],
        [true, false, 2, 3],
        [true, false, 3, 7],
        [true, true, 0, 7],
        [true, true, 2, 7]
    ])("worn %s, strict %s, difficulty %i: %i days", (worn, strict, difficulty, days) => {
        expect(eraseDelayDays({ worn, strict, difficulty })).toBe(days);
    });

    it("waits, opens for 48 hours, then has to be asked again", () => {
        const readyAt = eraseReadyAt(1000, 3);
        expect(eraseStep(3, undefined, 1000)).toBe("ask");
        expect(eraseStep(3, readyAt, readyAt - 1)).toBe("waiting");
        expect(eraseStep(3, readyAt, null)).toBe("waiting");
        expect(eraseStep(3, readyAt, readyAt)).toBe("ready");
        expect(eraseStep(3, readyAt, readyAt + ERASE_WINDOW_MS)).toBe("ask");
        expect(eraseStep(0, readyAt, 1000)).toBe("free");
    });

    it("an edited save can't bring the date closer", () => {
        const recovered = (saved: object, backup: object) => recoverSave({ padlock: saved }, true, [backup]).storage?.padlock;
        expect(recovered({ eraseAt: 10 }, { eraseAt: 5000 })).toEqual({ eraseAt: 5000 });
        expect(recovered({ eraseAt: 10 }, {})).toEqual({});
        expect(recovered({ eraseAt: 5000 }, { eraseAt: 5000 })).toEqual({ eraseAt: 5000 });
    });
});
