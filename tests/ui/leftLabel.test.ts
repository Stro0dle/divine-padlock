import { describe, expect, it, vi } from "vitest";
import { leftLabel } from "@/ui/components/labels";

vi.mock("@/i18n", () => ({ languageTag: () => "fr", t: (_key: string, values: { time: string }) => values.time.replace(/\s/g, " ") }));

const MINUTE = 60_000;

describe("leftLabel", () => {
    it("shows the two largest units", () => {
        expect(leftLabel(368 * MINUTE, 0)).toBe("6 h 8 min");
        expect(leftLabel((3 * 1440 + 125) * MINUTE, 0)).toBe("3 j 2 h");
        expect(leftLabel(30_000, 0)).toBe("1 min");
    });

    it("shows nothing once it is over", () => {
        expect(leftLabel(5, 5)).toBe("");
    });
});
