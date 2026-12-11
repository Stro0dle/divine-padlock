import { describe, expect, it } from "vitest";
import { collarLockBinds, sanitizeCollarLock } from "@/core/collarLock";

const OWNER = 200;
const fullOwner = (member: number) => member === OWNER;

describe("collarLockBinds", () => {
    it("binds only while that owner holds the full collar", () => {
        expect(collarLockBinds({ collarLockedTo: OWNER }, fullOwner)).toBe(true);
        expect(collarLockBinds({ collarLockedTo: 300 }, fullOwner)).toBe(false);
        expect(collarLockBinds({}, fullOwner)).toBe(false);
        expect(collarLockBinds({ collarLockedTo: OWNER }, () => false)).toBe(false);
    });
});

describe("sanitizeCollarLock", () => {
    it("keeps a valid member and name, drops the rest", () => {
        expect(sanitizeCollarLock({ collarLockedTo: OWNER, collarLockedToName: "Mistress" })).toEqual({ collarLockedTo: OWNER, collarLockedToName: "Mistress" });
        expect(sanitizeCollarLock({ collarLockedTo: OWNER, collarLockedToName: "x".repeat(51) })).toEqual({ collarLockedTo: OWNER });
        expect(sanitizeCollarLock({ collarLockedTo: -1, collarLockedToName: "Mistress" })).toEqual({});
        expect(sanitizeCollarLock({ collarLockedTo: 1.5 })).toEqual({});
    });
});
