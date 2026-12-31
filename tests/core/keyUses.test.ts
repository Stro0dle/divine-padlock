import { describe, expect, it } from "vitest";
import { addKeyUses, KEY_USE_EXPIRY_MS, KEY_USES_MAX, sanitizeKeyUses, usedKeyAround } from "@/core/keyUses";
import { CLOCK_MARGIN } from "@/core/eventLog";

describe("keyUses", () => {
    it("remembers each padlock opened, once a minute at most", () => {
        let list = addKeyUses(undefined, 42, ["ItemArms", "ItemLegs"], 1000);
        list = addKeyUses(list, 42, ["ItemArms"], 2000);
        expect(list).toEqual([{ m: 42, g: "ItemArms", t: 1000 }, { m: 42, g: "ItemLegs", t: 1000 }]);
        expect(addKeyUses(list, 42, ["ItemArms"], 70_000)).toHaveLength(3);
    });

    it("forgets old and extra entries", () => {
        expect(addKeyUses([{ m: 1, g: "ItemArms", t: 0 }], 2, ["ItemArms"], KEY_USE_EXPIRY_MS)).toEqual([{ m: 2, g: "ItemArms", t: KEY_USE_EXPIRY_MS }]);
        const many = Array.from({ length: KEY_USES_MAX }, (_, i) => ({ m: i, g: "ItemArms", t: i * 100_000 }));
        const next = addKeyUses(many, 999, ["ItemArms"], KEY_USES_MAX * 100_000);
        expect(next).toHaveLength(KEY_USES_MAX);
        expect(next.at(-1)!.m).toBe(999);
    });

    it("confirms an opening near the time the wearer's log gives", () => {
        const list = [{ m: 42, g: "ItemArms", t: 10_000_000 }];
        expect(usedKeyAround(list, 42, "ItemArms", 10_000_000 + CLOCK_MARGIN)).toBe(true);
        expect(usedKeyAround(list, 42, "ItemArms", 10_000_000 + CLOCK_MARGIN + 1)).toBe(false);
        expect(usedKeyAround(list, 42, "ItemLegs", 10_000_000)).toBe(false);
        expect(usedKeyAround(list, 7, "ItemArms", 10_000_000)).toBe(false);
        expect(usedKeyAround(undefined, 42, "ItemArms", 10_000_000)).toBe(false);
    });

    it("doesn't deny an opening older than what a full list remembers", () => {
        const full = Array.from({ length: KEY_USES_MAX }, (_, i) => ({ m: 1, g: "ItemArms", t: 10_000_000 + i }));
        expect(usedKeyAround(full, 42, "ItemArms", 5_000_000)).toBeUndefined();
        expect(usedKeyAround(full, 42, "ItemArms", 20_000_000)).toBe(false);
        expect(usedKeyAround(full.slice(1), 42, "ItemArms", 5_000_000)).toBe(false);
    });

    it("drops broken entries", () => {
        expect(sanitizeKeyUses([{ m: 1, g: "ItemArms", t: 5, x: 1 }, { m: -1, g: "ItemArms", t: 5 }, { m: 1, g: "Bad", t: 5 }, { m: 1, g: "ItemArms", t: "5" }, null]))
            .toEqual([{ m: 1, g: "ItemArms", t: 5 }]);
        expect(sanitizeKeyUses("x")).toEqual([]);
    });
});
