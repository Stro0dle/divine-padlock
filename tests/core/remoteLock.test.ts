import { describe, expect, it } from "vitest";
import { canApplyRemoteLock, remoteLockBinds, sanitizeRemoteLock } from "@/core/remoteLock";

const OWNER = 100;
const OTHER = 200;
const isOwner = (member: number) => member === OWNER;

describe("remote lock", () => {
    it("binds only while the locker is the current owner", () => {
        expect(remoteLockBinds({ lockedBy: OWNER }, isOwner)).toBe(true);
        expect(remoteLockBinds({ lockedBy: OTHER }, isOwner)).toBe(false);
        expect(remoteLockBinds({}, isOwner)).toBe(false);
    });

    it("lets only the owner turn it on, lock or unlock it", () => {
        expect(canApplyRemoteLock("on", {}, OTHER, isOwner)).toBe(false);
        expect(canApplyRemoteLock("on", {}, OWNER, isOwner)).toBe(true);
        expect(canApplyRemoteLock("on", { enabled: true }, OWNER, isOwner)).toBe(false);
        expect(canApplyRemoteLock("lock", { enabled: true }, OWNER, isOwner)).toBe(true);
        expect(canApplyRemoteLock("lock", { lockedBy: OWNER }, OWNER, isOwner)).toBe(false);
        expect(canApplyRemoteLock("unlock", { lockedBy: OWNER }, OWNER, isOwner)).toBe(true);
        expect(canApplyRemoteLock("unlock", {}, OWNER, isOwner)).toBe(false);
        expect(canApplyRemoteLock("unlock", { lockedBy: OWNER }, OTHER, isOwner)).toBe(false);
    });

    it("lets only the owner choose who can connect, locked or not", () => {
        expect(canApplyRemoteLock("role", {}, OWNER, isOwner)).toBe(true);
        expect(canApplyRemoteLock("role", { lockedBy: OWNER }, OWNER, isOwner)).toBe(true);
        expect(canApplyRemoteLock("role", {}, OTHER, isOwner)).toBe(false);
    });

    it("keeps a name only with its member number", () => {
        expect(sanitizeRemoteLock({ lockedBy: OWNER, lockedByName: "Aki" })).toEqual({ lockedBy: OWNER, lockedByName: "Aki" });
        expect(sanitizeRemoteLock({ lockedByName: "Aki" })).toEqual({});
        expect(sanitizeRemoteLock({ lockedBy: -1 })).toEqual({});
    });
});
