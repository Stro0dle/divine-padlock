import { describe, expect, it } from "vitest";
import {
    findSyncedConfig,
    isGroupSyncedWith,
    pruneSyncedConfigs,
    publicConfig,
    withGroupsAssigned,
    withoutGroups
} from "@/core/syncGroups";
import { BaseLock, KeyHolderRole } from "@/core/roles";
import type { SyncedConfig } from "@/core/types";

const G = (name: string) => name as AssetGroupItemName;

describe("withoutGroups", () => {
    it("removes groups and drops empty configs without mutating input", () => {
        const list: SyncedConfig[] = [
            { note: "a", groupNames: [G("ItemArms"), G("ItemLegs")] },
            { note: "b", groupNames: [G("ItemNeck")] }
        ];
        const result = withoutGroups(list, [G("ItemArms"), G("ItemNeck")]);
        expect(result).toEqual([{ note: "a", groupNames: [G("ItemLegs")] }]);
        expect(list[0].groupNames).toHaveLength(2);
    });

    it("handles an undefined list", () => {
        expect(withoutGroups(undefined, [G("ItemArms")])).toEqual([]);
    });
});

describe("withGroupsAssigned", () => {
    it("moves groups from their previous config", () => {
        const list: SyncedConfig[] = [{ note: "old", groupNames: [G("ItemArms"), G("ItemLegs")] }];
        const result = withGroupsAssigned(list, [G("ItemArms")], { note: "new" });
        expect(result).toEqual([
            { note: "old", groupNames: [G("ItemLegs")] },
            { note: "new", groupNames: [G("ItemArms")] }
        ]);
    });

    it("merges into an identical existing config and deduplicates", () => {
        const list: SyncedConfig[] = [{ note: "same", groupNames: [G("ItemArms")] }];
        const result = withGroupsAssigned(list, [G("ItemLegs"), G("ItemLegs")], { note: "same" });
        expect(result).toEqual([{ note: "same", groupNames: [G("ItemArms"), G("ItemLegs")] }]);
    });

    it("is a no-op for an empty group list", () => {
        expect(withGroupsAssigned(undefined, [], { note: "x" })).toEqual([]);
    });
});

describe("findSyncedConfig / isGroupSyncedWith", () => {
    const list: SyncedConfig[] = [
        { note: "n", combination: { type: "pin", hash: "h", salt: "s" }, groupNames: [G("ItemArms")] }
    ];

    it("returns the config without groupNames", () => {
        expect(findSyncedConfig(list, G("ItemArms"))).toEqual({ note: "n", combination: { type: "pin", hash: "h", salt: "s" } });
        expect(findSyncedConfig(list, G("ItemLegs"))).toBeNull();
    });

    it("compares configs while ignoring combination secrets", () => {
        expect(isGroupSyncedWith(list, G("ItemArms"), { note: "n", combination: { type: "pin" } })).toBe(true);
        expect(isGroupSyncedWith(list, G("ItemArms"), { note: "n", combination: { type: "password" } })).toBe(false);
        expect(isGroupSyncedWith(list, G("ItemLegs"), { note: "n" })).toBe(false);
    });

    it("treats unset options as their default value", () => {
        const synced: SyncedConfig[] = [{ note: "", memberNumbers: [2, 1], preventCheatButtons: false, unlockTime: "", groupNames: [G("ItemFeet")] }];
        expect(isGroupSyncedWith(synced, G("ItemFeet"), {
            baseLock: BaseLock.EXCLUSIVE, minimumRole: KeyHolderRole.PUBLIC, memberNumbers: [1, 2], preventCheatCommands: false
        })).toBe(true);
        expect(isGroupSyncedWith(synced, G("ItemFeet"), { minimumRole: KeyHolderRole.OWNER })).toBe(false);
        expect(isGroupSyncedWith(synced, G("ItemFeet"), { combination: { type: "pin" } })).toBe(false);
    });

    it("publicConfig strips hash and salt", () => {
        expect(publicConfig({ combination: { type: "pin", hash: "h", salt: "s" } })).toEqual({ combination: { type: "pin" } });
    });
});

describe("pruneSyncedConfigs", () => {
    it("drops groups that no longer have a padlock", () => {
        const list: SyncedConfig[] = [
            { groupNames: [G("ItemArms"), G("ItemLegs")] },
            { groupNames: [G("ItemNeck")] }
        ];
        const { list: result, changed } = pruneSyncedConfigs(list, (g) => g === G("ItemArms"));
        expect(changed).toBe(true);
        expect(result).toEqual([{ groupNames: [G("ItemArms")] }]);
    });

    it("reports no change when everything is kept", () => {
        const list: SyncedConfig[] = [{ groupNames: [G("ItemArms")] }];
        expect(pruneSyncedConfigs(list, () => true).changed).toBe(false);
    });
});
