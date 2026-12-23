import { describe, expect, it } from "vitest";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { BaseLock, KeyHolderRole, PutRole } from "@/core/roles";
import type { ModStorage } from "@/core/types";

const storage = (): ModStorage => ({
    version: "1.0.0",
    misc: { showRoomIndicator: false },
    remoteControl: { enabled: true },
    padlock: {
        enabled: true,
        putMinimumRole: PutRole.FRIEND,
        antiGarbleOff: true,
        antiDeafOff: true,
        antiDeafRole: PutRole.LOVER,
        antiGarbleRole: PutRole.FRIEND,
        bcxOff: true,
        bcxRole: PutRole.OWNER,
        itemChangesOff: true,
        itemRemovalOff: true,
        blockedBy: { items: { member: 77, name: "Mistress" }, cloth: { member: 78, name: "Stale" } },
        profiles: [{ name: "p", combination: { type: "pin", value: "123456" } }],
        synced: [{
            note: "shared",
            combination: { type: "pin", hash: "secret-hash", salt: "secret-salt" },
            groupNames: ["ItemArms" as AssetGroupItemName]
        }],
        locks: {
            ItemArms: {
                item: { name: "Cuffs", color: ["#fff"], property: { Effect: ["Lock"] } },
                owner: 123,
                baseLock: BaseLock.EXCLUSIVE,
                memberNumbers: [],
                combination: { type: "password", hash: "h", salt: "s" }
            }
        }
    }
});

describe("buildPublicSnapshot", () => {
    it("never leaks combination hashes, salts or profiles", () => {
        const json = JSON.stringify(buildPublicSnapshot(storage(), "1.0.0"));
        expect(json).not.toContain("secret-hash");
        expect(json).not.toContain("secret-salt");
        expect(json).not.toContain("\"h\"");
        expect(json).not.toContain("profiles");
        expect(json).not.toContain("123456");
    });

    it("keeps only the item name and compacts empty fields", () => {
        const snapshot = buildPublicSnapshot(storage(), "2.0.0");
        expect(snapshot.version).toBe("2.0.0");
        expect(snapshot.padlock.locks?.ItemArms).toEqual({
            item: { name: "Cuffs" },
            owner: 123,
            baseLock: BaseLock.EXCLUSIVE,
            combination: { type: "password" }
        });
        expect(snapshot.padlock.synced?.[0].combination).toEqual({ type: "pin" });
    });
});

describe("sanitizeRemoteStorage", () => {
    it("round-trips a public snapshot", () => {
        const snapshot = buildPublicSnapshot(storage(), "1.0.0");
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(snapshot)));
        expect(received?.padlock.locks?.ItemArms?.owner).toBe(123);
        expect(received?.padlock.putMinimumRole).toBe(PutRole.FRIEND);
        expect(received?.padlock.antiGarbleOff).toBe(true);
        expect(received?.padlock.antiDeafOff).toBe(true);
        expect(received?.padlock.antiDeafRole).toBe(PutRole.LOVER);
        expect(received?.padlock.antiGarbleRole).toBe(PutRole.FRIEND);
        expect(received?.padlock.bcxOff).toBe(true);
        expect(received?.padlock.bcxRole).toBe(PutRole.OWNER);
        expect(received?.padlock.itemChangesOff).toBe(true);
        expect(received?.padlock.itemRemovalOff).toBe(true);
        expect(received?.padlock.blockedBy).toEqual({ items: { member: 77, name: "Mistress" } });
        expect(received?.padlock.synced).toHaveLength(1);
    });

    it("rejects non-objects", () => {
        expect(sanitizeRemoteStorage(null)).toBeNull();
        expect(sanitizeRemoteStorage("x")).toBeNull();
        expect(sanitizeRemoteStorage({})).toBeNull();
    });

    it("drops malformed entries and unknown enum values", () => {
        const received = sanitizeRemoteStorage({
            version: "1",
            padlock: {
                enabled: "yes",
                putMinimumRole: "everyone",
                antiGarbleOff: "yes",
                antiDeafRole: "god",
                bcxOff: "yes",
                bcxRole: "god",
                locks: {
                    ItemArms: { item: { name: "Cuffs" }, owner: 1, minimumRole: "god", baseLock: "TimerPadlock" },
                    ItemLegs: { item: {}, owner: 1 },
                    NotAGroup: { item: { name: "X" }, owner: 1 },
                    ItemNeck: { item: { name: "Collar" }, owner: "1" }
                },
                synced: [{ groupNames: ["ItemArms", 5, "bad group"] }, { groupNames: [] }, "junk"]
            }
        });
        expect(received?.padlock.enabled).toBe(false);
        expect(received?.padlock.putMinimumRole).toBeUndefined();
        expect(received?.padlock.antiGarbleOff).toBeUndefined();
        expect(received?.padlock.antiDeafRole).toBeUndefined();
        expect(received?.padlock.bcxOff).toBeUndefined();
        expect(received?.padlock.bcxRole).toBeUndefined();
        expect(Object.keys(received?.padlock.locks ?? {})).toEqual(["ItemArms"]);
        expect(received?.padlock.locks?.ItemArms).toEqual({ item: { name: "Cuffs" }, owner: 1 });
        expect(received?.padlock.synced).toEqual([{ groupNames: ["ItemArms"] }]);
    });

    it("keeps valid key holder roles", () => {
        const received = sanitizeRemoteStorage({
            padlock: { locks: { ItemArms: { item: { name: "C" }, owner: 1, minimumRole: KeyHolderRole.LOVER } } }
        });
        expect(received?.padlock.locks?.ItemArms?.minimumRole).toBe(KeyHolderRole.LOVER);
    });
});

describe("strict mode and opaque padlocks", () => {
    it("shares the strict state and the opaque option, and reads them back", () => {
        const source = storage();
        Object.assign(source.padlock, { strict: true, strictSince: 1000, strictBy: 7, strictLockedBy: 8, allowStrictLock: true });
        source.padlock.locks!.ItemArms!.opaque = true;
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(buildPublicSnapshot(source, "1.5.0"))))!;
        expect(received.padlock).toMatchObject({ strict: true, strictSince: 1000, strictBy: 7, strictLockedBy: 8, allowStrictLock: true });
        expect(received.padlock.strictPermanent).toBeUndefined();
        expect(received.padlock.locks?.ItemArms?.opaque).toBe(true);
    });

    it("shares the outfit lock and reads it back", () => {
        const source = storage();
        source.padlock.locks!.ItemArms!.lockOutfit = true;
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(buildPublicSnapshot(source, "1.18.0"))))!;
        expect(received.padlock.locks?.ItemArms?.lockOutfit).toBe(true);
        expect(sanitizeRemoteStorage({ padlock: { locks: { ItemArms: { item: { name: "X" }, owner: 1, lockOutfit: "yes" } } } })
            ?.padlock.locks?.ItemArms?.lockOutfit).toBeUndefined();
    });

    it("shares the collar lock, never the owner's list of subs", () => {
        const source = storage();
        Object.assign(source.padlock, { collarLockedTo: 7, collarLockedToName: "Mistress", collarLockedSubs: [9] });
        const snapshot = buildPublicSnapshot(source, "1.25.0");
        expect(snapshot.padlock.collarLockedSubs).toBeUndefined();
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(snapshot)))!;
        expect(received.padlock).toMatchObject({ collarLockedTo: 7, collarLockedToName: "Mistress" });
        expect(sanitizeRemoteStorage({ padlock: { collarLockedTo: "7" } })?.padlock.collarLockedTo).toBeUndefined();
    });

    it("shares the owner's settings lock and the notify option", () => {
        const source = storage();
        Object.assign(source.padlock, { settingsLockedBy: 7, settingsLockedByName: "Mistress" });
        source.remoteControl.notifyOthers = false;
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(buildPublicSnapshot(source, "1.25.0"))))!;
        expect(received.padlock).toMatchObject({ settingsLockedBy: 7, settingsLockedByName: "Mistress" });
        expect(received.remoteControl.notifyOthers).toBe(false);
    });

    it("shares the single key option and reads it back", () => {
        const source = storage();
        source.padlock.locks!.ItemArms!.soleKey = true;
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(buildPublicSnapshot(source, "1.17.0"))))!;
        expect(received.padlock.locks?.ItemArms?.soleKey).toBe(true);
        expect(sanitizeRemoteStorage({ padlock: { locks: { ItemArms: { item: { name: "X" }, owner: 1, soleKey: "yes" } } } })
            ?.padlock.locks?.ItemArms?.soleKey).toBeUndefined();
    });
});

describe("remote wardrobe", () => {
    it("never shares the always-allowed member numbers", () => {
        const source = storage();
        source.remoteControl = { enabled: true, memberNumbers: [42] };
        const snapshot = buildPublicSnapshot(source, "1.22.0");
        expect(snapshot.remoteControl.enabled).toBe(true);
        expect(snapshot.remoteControl.memberNumbers).toBeUndefined();
    });

    it("shares the owner's lock and reads it back", () => {
        const source = storage();
        source.remoteControl = { enabled: true, lockedBy: 42, lockedByName: "Aki" };
        const received = sanitizeRemoteStorage(JSON.parse(JSON.stringify(buildPublicSnapshot(source, "1.22.0"))))!;
        expect(received.remoteControl).toMatchObject({ enabled: true, lockedBy: 42, lockedByName: "Aki" });
    });
});
