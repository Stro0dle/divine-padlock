import { describe, expect, it } from "vitest";
import { afcLoverNumbers } from "@/core/afcLovers";

describe("afcLoverNumbers", () => {
    it("reads member numbers", () => {
        expect(afcLoverNumbers({ AFC: { lovers: [{ memberNumber: 12 }, { memberNumber: "34" }] } })).toEqual([12, 34]);
    });

    it("ignores bad data", () => {
        expect(afcLoverNumbers(undefined)).toEqual([]);
        expect(afcLoverNumbers({ AFC: { lovers: "x" } })).toEqual([]);
        expect(afcLoverNumbers({ AFC: { lovers: [null, { memberNumber: -1 }, { memberNumber: 1.5 }, {}] } })).toEqual([]);
    });
});
