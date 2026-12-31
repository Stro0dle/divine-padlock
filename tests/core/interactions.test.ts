import { describe, expect, it } from "vitest";
import { interactionsPermission, isInteractionLevel, someoneCanInteract } from "@/core/interactions";
import { NO_RELATIONSHIP, PutRole } from "@/core/roles";

const owner = { ...NO_RELATIONSHIP, isOwner: true };
const lover = { ...NO_RELATIONSHIP, isLover: true };
const whitelisted = { ...NO_RELATIONSHIP, isWhitelisted: true };
const open = { interactionsRole: PutRole.PUBLIC };

describe("who can set the allowed interactions", () => {
    it("lets the owner set every level at once", () => {
        for (const level of [0, 1, 2, 3, 4, 5] as const) expect(interactionsPermission({}, 1, owner, 5, level)).toBe("direct");
    });

    it("refuses everyone else by default, and the wearer over the network", () => {
        expect(interactionsPermission({}, 2, lover, 1, 3)).toBe("denied");
        expect(interactionsPermission(open, 2, { ...lover, isSelf: true }, 1, 3)).toBe("denied");
    });

    it("never lets someone pick a level that shuts themselves out, or open to the blacklist", () => {
        const allowed = (rel: typeof lover) => ([0, 1, 2, 3, 4, 5] as const).filter((level) => interactionsPermission(open, 2, rel, 1, level) === "consent");
        expect(allowed(lover)).toEqual([1, 2, 3, 4]);
        expect(allowed({ ...lover, isAfcLover: true })).toEqual([1]);
        expect(allowed(whitelisted)).toEqual([1, 2, 3]);
        expect(allowed(NO_RELATIONSHIP)).toEqual([1]);
    });

    it("never lets someone loosen or lock a level that already shuts them out", () => {
        expect(interactionsPermission(open, 2, lover, 5, 1)).toBe("denied");
        expect(interactionsPermission(open, 2, lover, 5)).toBe("denied");
    });

    it("leaves a lock to whoever set it and the owner", () => {
        const locked = { ...open, blockedBy: { interactions: { member: 3, name: "X" } } };
        expect(interactionsPermission(locked, 2, lover, 1)).toBe("denied");
        expect(interactionsPermission(locked, 3, lover, 1)).toBe("consent");
        expect(interactionsPermission(locked, 1, owner, 1)).toBe("direct");
    });
});

describe("levels", () => {
    it("knows when nobody would be left", () => {
        expect(someoneCanInteract(5, { isOwned: false, hasLovers: true, hasAfcLovers: false })).toBe(false);
        expect(someoneCanInteract(4, { isOwned: false, hasLovers: false, hasAfcLovers: false })).toBe(false);
        expect(someoneCanInteract(4, { isOwned: false, hasLovers: true, hasAfcLovers: false })).toBe(true);
        expect(someoneCanInteract(3, { isOwned: false, hasLovers: false, hasAfcLovers: false })).toBe(true);
    });

    it("accepts only the game's levels", () => {
        expect([0, 5].every(isInteractionLevel)).toBe(true);
        expect([-1, 6, 1.5, "1", null].some(isInteractionLevel)).toBe(false);
    });
});
