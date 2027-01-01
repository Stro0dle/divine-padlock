// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { inputElement } from "@/sdk/ui/controls";

describe("padlock fields and password managers", () => {
    it.each([{}, { masked: true }, { multiline: true }])("tells them to skip the field %j", (options) => {
        const input = inputElement(options);
        for (const name of ["data-bwignore", "data-1p-ignore", "data-lpignore", "data-protonpass-ignore"]) expect(input.getAttribute(name)).toBe("true");
        expect(input.getAttribute("data-form-type")).toBe("other");
        expect(input.getAttribute("autocomplete")).toBe("off");
    });

    it("hides a combination without a password field", () => {
        const input = inputElement({ masked: true });
        expect(input.type).toBe("text");
        expect(input.classList.contains("up-input--masked")).toBe(true);
        expect(input.autocapitalize).toBe("off");
    });
});
