import { describe, expect, it } from "vitest";
import { copyName, withProfile } from "@/core/profiles";
import type { PadlockProfile } from "@/core/types";

const p = (name: string, note = ""): PadlockProfile => ({ name, note });

describe("withProfile", () => {
    it("replaces a profile with the same name in place", () => {
        expect(withProfile([p("a"), p("b")], p("a", "x"), 50)).toEqual([p("a", "x"), p("b")]);
    });

    it("appends a new profile", () => {
        expect(withProfile([p("a")], p("b"), 50)).toEqual([p("a"), p("b")]);
    });

    it("refuses a new profile past the limit, not a replacement", () => {
        expect(withProfile([p("a"), p("b")], p("c"), 2)).toBeNull();
        expect(withProfile([p("a"), p("b")], p("b", "x"), 2)).toEqual([p("a"), p("b", "x")]);
    });

    it("renames in place", () => {
        expect(withProfile([p("a"), p("b")], p("c"), 50, "a")).toEqual([p("c"), p("b")]);
    });

    it("renaming onto another name replaces that profile", () => {
        expect(withProfile([p("a"), p("b"), p("c")], p("c", "x"), 3, "a")).toEqual([p("c", "x"), p("b")]);
    });
});

describe("copyName", () => {
    it("numbers copies", () => {
        expect(copyName("Night", ["Night"], 60)).toBe("Night (2)");
        expect(copyName("Night", ["Night", "Night (2)"], 60)).toBe("Night (3)");
        expect(copyName("Night (2)", ["Night", "Night (2)"], 60)).toBe("Night (3)");
    });

    it("stays within the length limit", () => {
        const name = "x".repeat(60);
        const copy = copyName(name, [name], 60);
        expect(copy).toHaveLength(60);
        expect(copy.endsWith(" (2)")).toBe(true);
    });
});
