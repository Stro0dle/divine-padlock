import { describe, expect, it } from "vitest";
import { computeBox, defaultFontSize, sizeUnit } from "@/sdk/ui/layout";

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
        expect(css.fontSize).toBeUndefined();
    });

    it("uses size units for padding and font size", () => {
        expect(sizeUnit(canvas)).toBe(5);
        const css = computeBox({ padding: 2, fontSize: 3 }, canvas, viewport, true);
        expect(css).toMatchObject({ padding: "10px", fontSize: "15px" });
        expect(computeBox({}, canvas, viewport, true).fontSize).toBe(`${defaultFontSize(canvas)}px`);
    });

    it("keeps font sizes readable on small canvases", () => {
        const phone = { left: 0, top: 0, width: 780, height: 390 };
        expect(computeBox({ fontSize: 2.2 }, phone, viewport, true).fontSize).toBe("11px");
    });
});
