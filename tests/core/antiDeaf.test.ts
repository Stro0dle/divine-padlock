import { describe, expect, it } from "vitest";
import { antiDeafPermission, blockedByOther, sanitizeBlockedBy, setBlock } from "@/core/antiDeaf";
import { NO_RELATIONSHIP, PutRole } from "@/core/roles";

const rel = (extra: Partial<typeof NO_RELATIONSHIP>) => ({ ...NO_RELATIONSHIP, ...extra });

describe("antiDeafPermission", () => {
    it("lets the owner change it without consent", () => {
        expect(antiDeafPermission(undefined, rel({ isOwner: true }))).toBe("direct");
        expect(antiDeafPermission(PutRole.PUBLIC, rel({ isOwner: true }))).toBe("direct");
    });

    it("asks the wearer for anyone the role lets in", () => {
        expect(antiDeafPermission(PutRole.LOVER, rel({ isLover: true }))).toBe("consent");
        expect(antiDeafPermission(PutRole.PUBLIC, rel({}))).toBe("consent");
    });

    it("refuses below the role, owner only by default", () => {
        expect(antiDeafPermission(PutRole.LOVER, rel({ isFriend: true }))).toBe("denied");
        expect(antiDeafPermission(undefined, rel({ isLover: true }))).toBe("denied");
    });

    it("never goes through a request for the wearer", () => {
        expect(antiDeafPermission(PutRole.PUBLIC, rel({ isSelf: true }))).toBe("denied");
    });
});

describe("blocks set by others", () => {
    const SELF = 10;
    const OTHER = 20;

    it("keeps who turned it on, and forgets on lift", () => {
        const state: Parameters<typeof setBlock>[0] = {};
        setBlock(state, "bcx", true, { member: OTHER, name: "Mistress" });
        expect(state.bcxOff).toBe(true);
        expect(blockedByOther(state, "bcx", SELF)).toEqual({ member: OTHER, name: "Mistress" });
        setBlock(state, "bcx", false);
        expect(state.bcxOff).toBeUndefined();
        expect(state.blockedBy).toBeUndefined();
    });

    it("lets the wearer lift their own block", () => {
        const state: Parameters<typeof setBlock>[0] = {};
        setBlock(state, "deaf", true);
        expect(blockedByOther(state, "deaf", SELF)).toBeUndefined();
        setBlock(state, "deaf", true, { member: SELF, name: "Me" });
        expect(blockedByOther(state, "deaf", SELF)).toBeUndefined();
    });

    it("drops malformed or stale entries from saved data", () => {
        const raw = { garble: { member: OTHER, name: "A" }, deaf: { member: "20", name: "B" }, bcx: { member: OTHER, name: "C" } };
        expect(sanitizeBlockedBy(raw, (kind) => kind !== "bcx")).toEqual({ garble: { member: OTHER, name: "A" } });
        expect(sanitizeBlockedBy("junk", () => true)).toBeUndefined();
    });
});
