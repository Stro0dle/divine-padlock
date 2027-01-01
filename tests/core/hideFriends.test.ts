import { describe, expect, it } from "vitest";
import { friendHidden, maskPresence } from "@/core/hideFriends";
import { isMemberList } from "@/core/guards";
import { isOwnerSettingValue, canSetOwnerSetting } from "@/core/ownerSettings";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { createDefaultStorage } from "@/core/types";
import { PutRole } from "@/core/roles";

describe("hide friends configuration", () => {
    it("uses full blindness and defaults off on old saves", () => {
        expect(friendHidden({}, 3, 10)).toBe(false);
        expect(friendHidden({ hideFriends: true }, 2, 10)).toBe(false);
        expect(friendHidden({ hideFriends: true }, 3, 10)).toBe(true);
        expect(friendHidden({ hideFriends: true, visibleFriends: [10] }, 3, 10)).toBe(false);
    });
    it("rejects malformed or oversized exception lists", () => {
        expect(isMemberList([1, 2])).toBe(true);
        expect(isMemberList(["1"])).toBe(false);
        expect(isMemberList([-1])).toBe(false);
        expect(isMemberList([1.5])).toBe(false);
        expect(isMemberList(Array(101).fill(1))).toBe(false);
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
        const malformed = sanitizeRemoteStorage({ padlock: { hideFriends: "yes", hideFriendsRole: "invalid", visibleFriends: ["x", -1], blockedBy: { friends: { member: 1, name: "X" } } } });
        expect(malformed?.padlock.hideFriends).toBeUndefined();
        expect(malformed?.padlock.hideFriendsRole).toBeUndefined();
        expect(malformed?.padlock.visibleFriends).toEqual([]);
        expect(malformed?.padlock.blockedBy).toBeUndefined();
    });
    it("masks only hidden friends in a presence notice", () => {
        const mask = (text: string) => maskPresence(text, (member) => member !== 22, "X");
        expect(mask("Now online: Alice (11), Bob, Jr (22), Casey (33)")).toBe("Now online: X, Bob, Jr (22), X");
        expect(mask("现在离线：Alice (11)")).toBe("现在离线：X");
        expect(mask("Beep from Alice (11)")).toBe("Beep from Alice (11)");
    });
});
