import { describe, expect, it } from "vitest";
import { TriggerCooldown } from "@/core/cooldown";
import { applyReplacements, createTranslator } from "@/core/translator";

describe("TriggerCooldown", () => {
    it("trips when too many restores happen inside the window", () => {
        let now = 0;
        const cooldown = new TriggerCooldown(3, 1000, 5000, () => now);
        expect(cooldown.recordTrigger()).toBe(false);
        expect(cooldown.recordTrigger()).toBe(false);
        expect(cooldown.recordTrigger()).toBe(false);
        now = 500;
        expect(cooldown.recordTrigger()).toBe(true);
        expect(cooldown.active).toBe(true);
        expect(cooldown.remaining).toBe(5000);
        now = 5501;
        expect(cooldown.active).toBe(false);
    });

    it("does not trip when restores are spread out", () => {
        let now = 0;
        const cooldown = new TriggerCooldown(2, 1000, 5000, () => now);
        cooldown.recordTrigger();
        cooldown.recordTrigger();
        now = 2000;
        expect(cooldown.recordTrigger()).toBe(false);
        expect(cooldown.active).toBe(false);
    });

    it("can be reset", () => {
        const cooldown = new TriggerCooldown(0, 1000, 5000, () => 0);
        expect(cooldown.recordTrigger()).toBe(true);
        cooldown.reset();
        expect(cooldown.active).toBe(false);
    });
});

describe("translator", () => {
    const dictionaries = {
        en: { greet: "Hello $name", nested: { only: "english only" } },
        ru: { greet: "Привет $name" }
    };

    it("uses the current locale and falls back to the default one", () => {
        let locale = "RU";
        const t = createTranslator(dictionaries, "en", () => locale);
        expect(t("greet", { name: "Ann" })).toBe("Привет Ann");
        expect(t("nested.only")).toBe("english only");
        locale = "fr";
        expect(t("greet", { name: "Bob" })).toBe("Hello Bob");
    });

    it("returns the key for unknown entries", () => {
        const t = createTranslator(dictionaries, "en", () => "en");
        expect(t("missing.key")).toBe("missing.key");
        expect(t.has("missing.key")).toBe(false);
        expect(t.has("greet")).toBe(true);
        expect(t("nested")).toBe("nested");
    });

    it("replaces every occurrence", () => {
        expect(applyReplacements("$a-$a-$b", { a: 1, b: "x" })).toBe("1-1-x");
    });
});
