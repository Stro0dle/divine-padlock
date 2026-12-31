import { describe, expect, it } from "vitest";
import { friendHidden, friendsHidden, isVisibleFriends, sanitizeVisibleFriends } from "@/core/hideFriends";
import { isOwnerSettingValue, canSetOwnerSetting } from "@/core/ownerSettings";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { createDefaultStorage } from "@/core/types";
import { PutRole } from "@/core/roles";

describe("hide friends configuration", () => {
    it("uses full blindness and defaults off on old saves", () => {
        expect(friendsHidden({}, 3)).toBe(false);
        expect(friendsHidden({ hideFriends: true }, 2)).toBe(false);
        expect(friendsHidden({ hideFriends: true }, 3)).toBe(true);
        expect(friendHidden({ hideFriends: true, visibleFriends: [10] }, 3, 10)).toBe(false);
    });
    it("rejects malformed or oversized exception lists", () => {
        expect(isVisibleFriends([1, 2])).toBe(true);
        expect(isVisibleFriends(["1"])).toBe(false);
        expect(isVisibleFriends([-1])).toBe(false);
        expect(isVisibleFriends([1.5])).toBe(false);
        expect(isVisibleFriends(Array(101).fill(1))).toBe(false);
        expect(sanitizeVisibleFriends([1, 1, "2", -1, 3])).toEqual([1, 3]);
        expect(sanitizeVisibleFriends(null)).toEqual([]);
    });
    it("checks owner permissions and types for role and exception edits", () => {
        expect(isOwnerSettingValue("hideFriendsRole", PutRole.LOVER)).toBe(true);
        expect(isOwnerSettingValue("hideFriendsRole", true)).toBe(false);
        expect(isOwnerSettingValue("visibleFriends", [10])).toBe(true);
        expect(isOwnerSettingValue("visibleFriends", true)).toBe(false);
        const ctx = { isOwner: (id: number) => id === 1, padlocksRequired: false };
        expect(canSetOwnerSetting("visibleFriends", [10], 1, ctx)).toBe(true);
        expect(canSetOwnerSetting("visibleFriends", [10], 2, ctx)).toBe(false);
    });
    it("only sends exceptions in the owner's snapshot", () => {
        const storage = createDefaultStorage("test");
        Object.assign(storage.padlock, { hideFriends: true, hideFriendsRole: PutRole.LOVER, visibleFriends: [10], blockedBy: { friends: { member: 1, name: "Owner" } } });
        expect(JSON.stringify(buildPublicSnapshot(storage, "test"))).not.toContain("visibleFriends");
        const restored = sanitizeRemoteStorage(buildPublicSnapshot(storage, "test", true));
        expect(restored?.padlock).toMatchObject(storage.padlock);
        const malformed = sanitizeRemoteStorage({ padlock: { hideFriends: "yes", hideFriendsRole: "invalid", visibleFriends: ["1", -1], blockedBy: { friends: { member: 1, name: "X" } } } });
        expect(malformed?.padlock.hideFriends).toBeUndefined();
        expect(malformed?.padlock.hideFriendsRole).toBeUndefined();
        expect(malformed?.padlock.visibleFriends).toEqual([]);
        expect(malformed?.padlock.blockedBy).toBeUndefined();
    });
});
