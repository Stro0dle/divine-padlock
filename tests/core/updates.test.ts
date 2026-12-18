import { describe, expect, it } from "vitest";
import { BaseLock, KeyHolderRole } from "@/core/roles";
import { isStrictCombination, isValidUnlockTime, parseMemberNumbersInput, sanitizeMemberNumbers, sanitizePadlockUpdate, type UpdateContext } from "@/core/updates";

const ctx = (overrides: Partial<UpdateContext> = {}): UpdateContext => ({
    authorized: true,
    current: {},
    canSetRole: () => true,
    canUseBaseLock: () => true,
    ...overrides
});

describe("sanitizeMemberNumbers", () => {
    it("parses, deduplicates and drops invalid values", () => {
        expect(sanitizeMemberNumbers([1, "2", 2, -3, 1.5, "abc", null])).toEqual([1, 2]);
        expect(sanitizeMemberNumbers("nope")).toEqual([]);
    });

    it("caps the list length", () => {
        expect(sanitizeMemberNumbers([1, 2, 3, 4], 2)).toEqual([1, 2]);
    });
});

describe("parseMemberNumbersInput", () => {
    it("splits on spaces, commas and semicolons and reports invalid tokens", () => {
        expect(parseMemberNumbersInput("12, 34;56  78 x9")).toEqual({ numbers: [12, 34, 56, 78], invalid: ["x9"] });
    });
});

describe("isValidUnlockTime", () => {
    it("accepts empty strings and ISO dates", () => {
        expect(isValidUnlockTime("")).toBe(true);
        expect(isValidUnlockTime("2030-01-01T00:00:00.000Z")).toBe(true);
        expect(isValidUnlockTime("not a date")).toBe(false);
        expect(isValidUnlockTime(5)).toBe(false);
    });
});

describe("sanitizePadlockUpdate", () => {
    it("rejects unauthorized senders as a whole", () => {
        expect(sanitizePadlockUpdate({ note: "x" }, ctx({ authorized: false }))).toEqual({ valid: false });
    });

    it("keeps valid fields and never forwards the unlock combination", () => {
        const result = sanitizePadlockUpdate({ note: "hello", preventCheatButtons: true, combinationToUnlock: "123456" }, ctx());
        expect(result).toEqual({ valid: true, data: { note: "hello", preventCheatButtons: true } });
    });

    it("accepts valid combinations, resets, and drops invalid ones", () => {
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "pin", value: "12345678" } }, ctx()))
            .toEqual({ valid: true, data: { combinationToLock: { type: "pin", value: "12345678" } } });
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "password", value: "two words" } }, ctx()))
            .toEqual({ valid: true, data: { combinationToLock: { type: "password", value: "two words" } } });
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "pin", value: "  " } }, ctx()))
            .toEqual({ valid: true, data: { combinationToLock: { type: "pin", value: "" } } });
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "pin", value: "123456" } }, ctx()))
            .toEqual({ valid: true, data: {} });
    });

    it("drops roles and base locks the sender is not allowed to set", () => {
        const result = sanitizePadlockUpdate(
            { minimumRole: KeyHolderRole.OWNER, baseLock: BaseLock.OWNER },
            ctx({ canSetRole: () => false, canUseBaseLock: () => false })
        );
        expect(result).toEqual({ valid: true, data: {} });
    });

    it("raises the minimum role to what the base lock requires and clears member numbers", () => {
        const result = sanitizePadlockUpdate(
            { baseLock: BaseLock.LOVERS, minimumRole: KeyHolderRole.FRIEND, memberNumbers: [1, 2] },
            ctx()
        );
        expect(result).toEqual({
            valid: true,
            data: { baseLock: BaseLock.LOVERS, minimumRole: KeyHolderRole.LOVER, memberNumbers: [] }
        });
    });

    it("clears member numbers sent for a padlock whose current base lock is not exclusive", () => {
        const result = sanitizePadlockUpdate({ memberNumbers: [5] }, ctx({ current: { baseLock: BaseLock.OWNER } }));
        expect(result).toEqual({ valid: true, data: { memberNumbers: [] } });
    });

    it("keeps the outfit lock only as a boolean", () => {
        expect(sanitizePadlockUpdate({ lockOutfit: true }, ctx())).toEqual({ valid: true, data: { lockOutfit: true } });
        expect(sanitizePadlockUpdate({ lockOutfit: "yes" as unknown as boolean }, ctx())).toEqual({ valid: true, data: {} });
    });

    it("truncates long notes and ignores invalid unlock times", () => {
        const result = sanitizePadlockUpdate({ note: "x".repeat(5000), unlockTime: "garbage" }, ctx());
        expect(result.valid && result.data.note?.length).toBe(1000);
        expect(result.valid && "unlockTime" in result.data).toBe(false);
    });
});

describe("strict mode", () => {
    it("refuses PINs and short passwords, accepts long passwords", () => {
        const strict = ctx({ strict: true });
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "pin", value: "123456" } }, strict))
            .toEqual({ valid: true, data: {} });
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "password", value: "short" } }, strict))
            .toEqual({ valid: true, data: {} });
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "password", value: "LongEnough1" } }, strict))
            .toEqual({ valid: true, data: { combinationToLock: { type: "password", value: "LongEnough1" } } });
    });

    it("still allows removing the combination", () => {
        expect(sanitizePadlockUpdate({ combinationToLock: { type: "pin", value: "" } }, ctx({ strict: true })))
            .toEqual({ valid: true, data: { combinationToLock: { type: "pin", value: "" } } });
    });

    it("keeps cheat protections on", () => {
        const result = sanitizePadlockUpdate({ preventCheatButtons: false, preventCheatCommands: false }, ctx({ strict: true }));
        expect(result).toEqual({ valid: true, data: { preventCheatButtons: true, preventCheatCommands: true } });
    });

    it("isStrictCombination", () => {
        expect(isStrictCombination("password", "12345678")).toBe(true);
        expect(isStrictCombination("password", "1234567")).toBe(false);
        expect(isStrictCombination("pin", "12345678")).toBe(false);
    });
});

describe("single key", () => {
    it("turns on directly when allowed", () => {
        expect(sanitizePadlockUpdate({ soleKey: true }, ctx({ soleKey: "allowed" }))).toEqual({ valid: true, data: { soleKey: true } });
    });

    it("waits for the wearer's consent instead of turning on", () => {
        expect(sanitizePadlockUpdate({ soleKey: true }, ctx({ soleKey: "consent" })))
            .toEqual({ valid: true, data: {}, soleKeyConsent: true });
    });

    it("is dropped when denied (absent permission means denied)", () => {
        expect(sanitizePadlockUpdate({ soleKey: true }, ctx({ soleKey: "denied" }))).toEqual({ valid: true, data: {} });
        expect(sanitizePadlockUpdate({ soleKey: true }, ctx())).toEqual({ valid: true, data: {} });
    });

    it("stays on without asking again when it already is", () => {
        expect(sanitizePadlockUpdate({ soleKey: true }, ctx({ soleKey: "consent", current: { soleKey: true } })))
            .toEqual({ valid: true, data: { soleKey: true } });
    });

    it("can always be turned off by an authorized sender", () => {
        expect(sanitizePadlockUpdate({ soleKey: false }, ctx({ current: { soleKey: true } }))).toEqual({ valid: true, data: { soleKey: false } });
    });

    it("rejects unauthorized senders", () => {
        expect(sanitizePadlockUpdate({ soleKey: true }, ctx({ authorized: false, soleKey: "allowed" }))).toEqual({ valid: false });
    });
});
