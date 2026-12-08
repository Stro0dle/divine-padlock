import { describe, expect, it } from "vitest";
import { computeBox, defaultFontSize, sizeUnit, stepIndex } from "@/sdk/ui/layout";

// Canvas drawn at half scale (1000×500), offset by (100, 50) in a 1200×700 window.
const canvas = { left: 100, top: 50, width: 1000, height: 500 };
const viewport = { width: 1200, height: 700 };

describe("computeBox", () => {
    it("scales top-left placements", () => {
        const css = computeBox({ x: 200, y: 100, width: 400, height: 80 }, canvas, viewport, true);
        expect(css).toMatchObject({ position: "fixed", left: "200px", top: "100px", width: "200px", height: "40px" });
        expect(css.right).toBeUndefined();
    });

    it("measures right / bottom anchors from the canvas edges", () => {
        const css = computeBox({ x: 80, y: 50, anchor: "bottom-right" }, canvas, viewport, true);
        // right: window 1200 - canvas right edge 1100 + 80/2 = 140
        // bottom: window 700 - canvas bottom edge 550 + 50/2 = 175
        expect(css).toMatchObject({ right: "140px", bottom: "175px" });
        expect(css.left).toBeUndefined();
        expect(css.top).toBeUndefined();
    });

    it("centers on the canvas", () => {
        const css = computeBox({ center: true, x: 5, y: 5 }, canvas, viewport, true);
        expect(css).toMatchObject({ left: "600px", top: "300px", transform: "translate(-50%, -50%)" });
    });

    it("does not position children of containers", () => {
        const css = computeBox({ x: 10, y: 10, width: 100 }, canvas, viewport, false);
        expect(css.position).toBeUndefined();
        expect(css.left).toBeUndefined();
        expect(css.width).toBe("50px");
    });

    it("uses size units for padding and font size", () => {
        expect(sizeUnit(canvas)).toBe(5);
        const css = computeBox({ padding: 2, fontSize: 3 }, canvas, viewport, true);
        expect(css).toMatchObject({ padding: "10px", fontSize: "15px" });
        expect(computeBox({}, canvas, viewport, true).fontSize).toBe(`${defaultFontSize(canvas)}px`);
    });
});

describe("stepIndex", () => {
    const disabled = (set: number[]) => (i: number) => set.includes(i);

    it("moves to the neighbour", () => {
        expect(stepIndex(5, 2, 1, disabled([]))).toBe(3);
        expect(stepIndex(5, 2, -1, disabled([]))).toBe(1);
    });

    it("skips disabled entries", () => {
        expect(stepIndex(5, 0, 1, disabled([1, 2]))).toBe(3);
        expect(stepIndex(5, 4, -1, disabled([3]))).toBe(2);
    });

    it("stays put at the ends or when everything that way is disabled", () => {
        expect(stepIndex(5, 4, 1, disabled([]))).toBe(4);
        expect(stepIndex(5, 0, -1, disabled([]))).toBe(0);
        expect(stepIndex(5, 1, 1, disabled([2, 3, 4]))).toBe(1);
    });
});
