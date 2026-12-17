import { describe, expect, it } from "vitest";
import { hideSave, revealSave } from "@/core/saveCodec";

const base64 = "N4IgzgpgTgzglgYwgSQHYDcIgFwgIwgA0IAZnADZwAuAvkA=";

describe("save codec", () => {
    it("round-trips", () => {
        const hidden = hideSave(base64, 1234);
        expect(hidden).not.toContain("N4Igzgpg");
        expect(revealSave(hidden, 1234)).toBe(base64);
    });

    it("reads old saves as they are", () => {
        expect(revealSave(base64, 1234)).toBe(base64);
    });

    it("does not reveal with another member number", () => {
        expect(revealSave(hideSave(base64, 1234), 1235)).not.toBe(base64);
    });

    it("rejects characters outside base64", () => {
        expect(revealSave("~abc!", 1)).toBeNull();
    });
});
