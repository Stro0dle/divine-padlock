import { describe, expect, it } from "vitest";
import { canChangeStrictLockOption, canMakeStrictPermanent, canUnlockStrict, keyholderCanLockStrict, ownerCanLockStrict, ownerCanSetPermanent, ownerCanSetStrict, sanitizeStrictState, STRICT_MIN_DURATION_MS, strictHeldByOwner, wearerStrictBlock, type StrictContext, type StrictState } from "@/core/strict";

const SELF = 100;
const OWNER = 200;
const KEYHOLDER = 300;
const START = 1_700_000_000_000;
const AFTER = START + STRICT_MIN_DURATION_MS;

const ctx = (overrides: Partial<StrictContext> = {}): StrictContext => ({
    self: SELF,
    now: AFTER,
    wearsPadlocks: false,
    isOwner: (member) => member === OWNER,
    isFullOwner: (member) => member === OWNER,
    ...overrides
});

const own = (overrides: Partial<StrictState> = {}): StrictState => ({ strict: true, strictSince: START, strictBy: SELF, ...overrides });

describe("wearerStrictBlock", () => {
    it("lets the wearer turn it off after 7 days without padlocks", () => {
        expect(wearerStrictBlock(own(), ctx())).toBeNull();
        expect(wearerStrictBlock({}, ctx())).toBeNull();
    });

    it("keeps it on for 7 days, and fails closed without server time", () => {
        expect(wearerStrictBlock(own(), ctx({ now: AFTER - 1 }))).toBe("minimum");
        expect(wearerStrictBlock(own(), ctx({ now: null }))).toBe("minimum");
    });

    it("keeps it on while a padlock is worn", () => {
        expect(wearerStrictBlock(own(), ctx({ wearsPadlocks: true }))).toBe("worn");
    });

    it("frees what the owner set once the owner is gone, but keeps the rest", () => {
        const absent = ctx({ ownerAbsent: true });
        expect(wearerStrictBlock(own({ strictPermanent: true }), absent)).toBeNull();
        expect(wearerStrictBlock(own({ strictPermanent: true, strictPermanentBy: OWNER }), absent)).toBeNull();
        expect(wearerStrictBlock(own({ strictPermanent: true, strictPermanentBy: SELF }), absent)).toBe("permanent");
        expect(wearerStrictBlock(own({ strictBy: OWNER, strictPermanent: true, strictPermanentBy: SELF }), absent)).toBe("permanent");
        expect(wearerStrictBlock(own({ strictBy: OWNER }), absent)).toBeNull();
        expect(wearerStrictBlock(own({ strictLockedBy: OWNER }), absent)).toBeNull();
        expect(wearerStrictBlock(own({ strictLockedBy: KEYHOLDER }), absent)).toBe("locked");
        expect(wearerStrictBlock(own({ strictPermanent: true }), ctx({ ownerAbsent: true, wearsPadlocks: true }))).toBe("worn");
        expect(wearerStrictBlock(own({ strictPermanent: true }), ctx())).toBe("permanent");
    });

    it("is bound by the current owner only", () => {
        expect(wearerStrictBlock(own({ strictBy: OWNER }), ctx())).toBe("forced");
        expect(wearerStrictBlock(own({ strictBy: OWNER }), ctx({ isOwner: () => false }))).toBeNull();
    });

    it("is bound by a keyholder lock and by permanent mode", () => {
        expect(wearerStrictBlock(own({ strictLockedBy: KEYHOLDER }), ctx())).toBe("locked");
        expect(wearerStrictBlock(own({ strictPermanent: true, strictBy: OWNER }), ctx())).toBe("permanent");
    });

    it("applies no minimum to data saved before it existed", () => {
        expect(wearerStrictBlock({ strict: true }, ctx({ now: null }))).toBeNull();
    });
});

describe("strictHeldByOwner", () => {
    it("is only what the owner set, never the wearer or a keyholder", () => {
        expect(strictHeldByOwner(own({ strictPermanent: true, strictPermanentBy: OWNER }), ctx())).toBe(true);
        expect(strictHeldByOwner(own({ strictBy: OWNER }), ctx())).toBe(true);
        expect(strictHeldByOwner(own({ strictLockedBy: OWNER }), ctx())).toBe(true);
        expect(strictHeldByOwner(own({ strictPermanent: true, strictPermanentBy: SELF }), ctx())).toBe(false);
        expect(strictHeldByOwner(own({ strictLockedBy: KEYHOLDER }), ctx())).toBe(false);
        expect(strictHeldByOwner(own(), ctx())).toBe(false);
    });
});

describe("canMakeStrictPermanent", () => {
    it("is possible at once, even tied up and padlocked", () => {
        expect(canMakeStrictPermanent(own())).toBe(true);
        expect(canMakeStrictPermanent({ strict: true })).toBe(true);
        expect(canMakeStrictPermanent(own({ strictBy: OWNER, strictLockedBy: KEYHOLDER }))).toBe(true);
    });

    it("needs strict mode on, not already permanent", () => {
        expect(canMakeStrictPermanent({})).toBe(false);
        expect(canMakeStrictPermanent(own({ strictPermanent: true }))).toBe(false);
    });
});

describe("ownerCanLockStrict", () => {
    it("ignores the wearer's keyholder-lock option", () => {
        expect(ownerCanLockStrict(own())).toBe(true);
        expect(ownerCanLockStrict(own({ allowStrictLock: true }))).toBe(true);
    });

    it("needs strict mode on, unlocked, not permanent", () => {
        expect(ownerCanLockStrict({})).toBe(false);
        expect(ownerCanLockStrict(own({ strictLockedBy: KEYHOLDER }))).toBe(false);
        expect(ownerCanLockStrict(own({ strictPermanent: true }))).toBe(false);
    });
});

describe("owner and keyholders", () => {
    it("the owner controls strict mode unless it is permanent", () => {
        expect(ownerCanSetStrict({})).toBe(true);
        expect(ownerCanSetStrict(own({ strictLockedBy: KEYHOLDER }))).toBe(true);
        expect(ownerCanSetStrict(own({ strictPermanent: true }))).toBe(false);
    });

    it("a keyholder can lock only when the wearer allows it", () => {
        expect(keyholderCanLockStrict(own())).toBe(false);
        expect(keyholderCanLockStrict(own({ allowStrictLock: true }))).toBe(true);
        expect(keyholderCanLockStrict({ allowStrictLock: true })).toBe(false);
        expect(keyholderCanLockStrict(own({ allowStrictLock: true, strictLockedBy: KEYHOLDER }))).toBe(false);
        expect(keyholderCanLockStrict(own({ allowStrictLock: true, strictPermanent: true }))).toBe(false);
    });

    it("only the locking keyholder or the owner can unlock", () => {
        const locked = own({ strictLockedBy: KEYHOLDER });
        expect(canUnlockStrict(locked, KEYHOLDER, ctx())).toBe(true);
        expect(canUnlockStrict(locked, OWNER, ctx())).toBe(true);
        expect(canUnlockStrict(locked, SELF, ctx())).toBe(false);
        expect(canUnlockStrict(locked, 999, ctx())).toBe(false);
        expect(canUnlockStrict(own(), KEYHOLDER, ctx())).toBe(false);
    });

    it("the wearer cannot withdraw the option while a lock holds", () => {
        expect(canChangeStrictLockOption(own({ allowStrictLock: true }))).toBe(true);
        expect(canChangeStrictLockOption(own({ allowStrictLock: true, strictLockedBy: KEYHOLDER }))).toBe(false);
        expect(canChangeStrictLockOption(own({ strictPermanent: true }))).toBe(false);
    });
});

describe("ownerCanSetPermanent", () => {
    const trial = ctx({ isFullOwner: () => false });

    it("lets a full-collar owner make it permanent and lift it, even when the wearer made it permanent", () => {
        expect(ownerCanSetPermanent(own(), true, OWNER, ctx())).toBe(true);
        expect(ownerCanSetPermanent(own({ strictPermanent: true }), false, OWNER, ctx())).toBe(true);
    });

    it("refuses trial owners, others, no-ops and strict mode off", () => {
        expect(ownerCanSetPermanent(own(), true, OWNER, trial)).toBe(false);
        expect(ownerCanSetPermanent(own({ strictPermanent: true }), false, OWNER, trial)).toBe(false);
        expect(ownerCanSetPermanent(own(), true, KEYHOLDER, ctx())).toBe(false);
        expect(ownerCanSetPermanent(own({ strictPermanent: true }), true, OWNER, ctx())).toBe(false);
        expect(ownerCanSetPermanent(own(), false, OWNER, ctx())).toBe(false);
        expect(ownerCanSetPermanent({}, true, OWNER, ctx())).toBe(false);
    });
});

describe("sanitizeStrictState", () => {
    it("keeps well-formed fields only", () => {
        expect(sanitizeStrictState({
            strict: true, strictSince: START, strictBy: OWNER, strictPermanent: true, strictPermanentBy: SELF, strictLockedBy: KEYHOLDER, allowStrictLock: true, extra: 1
        })).toEqual({ strict: true, strictSince: START, strictBy: OWNER, strictPermanent: true, strictPermanentBy: SELF, strictLockedBy: KEYHOLDER, allowStrictLock: true });
        expect(sanitizeStrictState({ strict: "yes", strictSince: -1, strictBy: 1.5, strictPermanent: 1 })).toEqual({});
    });

    it("keeps a name only with its member number", () => {
        expect(sanitizeStrictState({ strict: true, strictBy: OWNER, strictByName: "Aki", strictLockedByName: "Remi" })).toEqual({ strict: true, strictBy: OWNER, strictByName: "Aki" });
        expect(sanitizeStrictState({ strict: true, strictLockedBy: KEYHOLDER, strictLockedByName: "x".repeat(51) })).toEqual({ strict: true, strictLockedBy: KEYHOLDER });
    });

    it("drops the strict details when strict mode is off", () => {
        expect(sanitizeStrictState({ strict: false, strictPermanent: true, allowStrictLock: true, remoteUndoOff: true }))
            .toEqual({ allowStrictLock: true, remoteUndoOff: true });
    });
});
