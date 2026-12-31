import { describe, expect, it } from "vitest";
import { canSetOwnerSetting, isOwnerSettingValue, sanitizeSettingsLock, settingsLockBinds } from "@/core/ownerSettings";
import { PutRole } from "@/core/roles";

const OWNER = 200;
const LOCKER = 300;
const ctx = (padlocksRequired = false) => ({ isOwner: (member: number) => member === OWNER, strictLockedBy: LOCKER, padlocksRequired });

describe("canSetOwnerSetting", () => {
    it("lets the owner set everything", () => {
        expect(canSetOwnerSetting("putMinimumRole", PutRole.FRIEND, OWNER, ctx())).toBe(true);
        expect(canSetOwnerSetting("notifyOthers", false, OWNER, ctx())).toBe(true);
        expect(canSetOwnerSetting("padlocksEnabled", false, OWNER, ctx())).toBe(true);
    });

    it("lets whoever locked strict mode set only the /rdress undo", () => {
        expect(canSetOwnerSetting("remoteUndo", false, LOCKER, ctx())).toBe(true);
        expect(canSetOwnerSetting("allowStrictLock", true, LOCKER, ctx())).toBe(false);
        expect(canSetOwnerSetting("remoteUndo", false, 400, ctx())).toBe(false);
    });

    it("never turns padlocks off while worn or in strict mode", () => {
        expect(canSetOwnerSetting("padlocksEnabled", false, OWNER, ctx(true))).toBe(false);
        expect(canSetOwnerSetting("padlocksEnabled", true, OWNER, ctx(true))).toBe(true);
    });
});

describe("settings lock", () => {
    it("binds only while that owner is still the owner", () => {
        expect(settingsLockBinds({ settingsLockedBy: OWNER }, (member) => member === OWNER)).toBe(true);
        expect(settingsLockBinds({ settingsLockedBy: OWNER }, () => false)).toBe(false);
        expect(settingsLockBinds({}, () => true)).toBe(false);
    });

    it("validates values and saved data", () => {
        expect(isOwnerSettingValue("putMinimumRole", PutRole.OWNER)).toBe(true);
        expect(isOwnerSettingValue("putMinimumRole", "nobody")).toBe(false);
        expect(isOwnerSettingValue("remoteUndo", "yes")).toBe(false);
        expect(isOwnerSettingValue("antiDeafRole", PutRole.LOVER)).toBe(true);
        expect(isOwnerSettingValue("antiDeafRole", true)).toBe(false);
        expect(isOwnerSettingValue("antiGarbleRole", PutRole.FRIEND)).toBe(true);
        expect(isOwnerSettingValue("bcxRole", PutRole.LOVER)).toBe(true);
        expect(isOwnerSettingValue("bcxRole", true)).toBe(false);
        expect(sanitizeSettingsLock({ settingsLockedBy: OWNER, settingsLockedByName: "Mistress" })).toEqual({ settingsLockedBy: OWNER, settingsLockedByName: "Mistress" });
        expect(sanitizeSettingsLock({ settingsLockedBy: "200" })).toEqual({});
        expect(sanitizeSettingsLock({ settingsLockedBy: OWNER, lockedInteractions: 5 })).toEqual({ settingsLockedBy: OWNER, lockedInteractions: 5 });
        expect(sanitizeSettingsLock({ settingsLockedBy: OWNER, lockedInteractions: 9 })).toEqual({ settingsLockedBy: OWNER });
        expect(isOwnerSettingValue("allowedInteractions", 0)).toBe(true);
        expect(isOwnerSettingValue("allowedInteractions", 6)).toBe(false);
        expect(isOwnerSettingValue("allowedInteractions", PutRole.OWNER)).toBe(false);
    });
});
