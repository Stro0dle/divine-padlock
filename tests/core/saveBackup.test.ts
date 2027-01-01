import { describe, expect, it } from "vitest";
import { backupOf, recoverSave } from "@/core/saveBackup";

const save = () => ({
    version: "1.29.0",
    padlock: {
        enabled: true,
        locks: { ItemArms: { item: { name: "Armbinder" }, owner: 7 } } as Record<string, unknown>,
        strict: true as boolean | undefined,
        lastSeen: 100,
        log: [{ t: 1, kind: "locked" }]
    },
    ledger: { "9": { name: "A", seenAt: 1, padlocks: {} } },
    remoteControl: {},
    misc: {}
});

const copy = (value: unknown) => JSON.parse(JSON.stringify(value));

describe("backupOf", () => {
    it("keeps only padlock, strict and lock fields", () => {
        expect(backupOf(save())).toEqual({ enabled: true, locks: save().padlock.locks, strict: true });
    });
});

describe("recoverSave", () => {
    it("keeps a save that matches its backup", () => {
        const saved = save();
        expect(recoverSave(saved, true, [copy(backupOf(saved))])).toEqual({ storage: saved, edited: false });
    });

    it("does not call an upgraded outfit lock an edited save", () => {
        const saved = save();
        const backup = copy(backupOf(saved));
        backup.locks.ItemArms.lockOutfit = true;
        expect(recoverSave(saved, true, [backup])).toEqual({ storage: saved, edited: false });
    });

    it("ignores changes to other fields", () => {
        const backup = copy(backupOf(save()));
        const saved = save();
        saved.padlock.lastSeen = 999;
        saved.padlock.log = [];
        saved.ledger = {} as never;
        expect(recoverSave(saved, true, [backup]).edited).toBe(false);
    });

    it("keeps the save when there is no backup", () => {
        const saved = save();
        expect(recoverSave(saved, true, [null])).toEqual({ storage: saved, edited: false });
        expect(recoverSave(null, true, [undefined])).toEqual({ storage: null, edited: false });
    });

    it("puts back the padlocks and strict mode of an edited save", () => {
        const backup = copy(backupOf(save()));
        const edited = save();
        edited.padlock.locks = {};
        delete edited.padlock.strict;
        edited.padlock.lastSeen = 500;
        const result = recoverSave(edited, true, [backup]);
        expect(result.edited).toBe(true);
        expect(result.storage!.padlock).toEqual({ ...save().padlock, lastSeen: 500 });
        expect(result.storage!.ledger).toEqual(edited.ledger);
    });

    it("keeps what the save has even when a copy lost it", () => {
        const saved = save();
        const emptied = copy(backupOf({ ...save(), padlock: { enabled: true } }));
        expect(recoverSave(saved, true, [emptied])).toEqual({ storage: saved, edited: false });
    });

    it("keeps every padlock found in the save or any copy", () => {
        const saved = save();
        const legs = copy(backupOf({ padlock: { ...save().padlock, locks: { ItemLegs: { item: { name: "Rope" }, owner: 8 } } } }));
        const result = recoverSave(saved, true, [legs, copy(backupOf(saved))]);
        expect(result.edited).toBe(true);
        expect(Object.keys((result.storage!.padlock as Record<string, unknown>).locks as object)).toEqual(["ItemArms", "ItemLegs"]);
    });

    it("keeps the stricter settings of a padlock edited in the save", () => {
        const padlock = { item: { name: "Armbinder" }, owner: 7, placedAt: 100, unlockTime: "2030-01-01T00:00:00.000Z", minimumRole: "owner", memberNumbers: [3], soleKey: true };
        const backup = copy(backupOf({ padlock: { locks: { ItemArms: padlock } } }));
        const edited = { padlock: { locks: { ItemArms: { item: { name: "Armbinder" }, owner: 7, placedAt: 9_000, unlockTime: "2020-01-01T00:00:00.000Z", minimumRole: "public", memberNumbers: [3, 1] } } } };
        const result = recoverSave(edited, true, [backup, copy(backup)]);
        expect(result.edited).toBe(true);
        expect((result.storage!.padlock as Record<string, any>).locks.ItemArms).toEqual(padlock);
    });

    it("keeps the item most sources agree on and that still exists", () => {
        const backup = copy(backupOf(save()));
        const edited = save();
        edited.padlock.locks = { ItemArms: { item: { name: "Missing" }, owner: 7 } };
        const locks = (result: ReturnType<typeof recoverSave>) => (result.storage!.padlock as Record<string, any>).locks.ItemArms.item.name;
        expect(locks(recoverSave(edited, true, [backup, copy(backup)]))).toBe("Armbinder");
        expect(locks(recoverSave(edited, true, [backup], (_group, name) => name !== "Missing"))).toBe("Armbinder");
        expect(locks(recoverSave(edited, true, [{ locks: { ItemArms: null } }]))).toBe("Missing");
    });

    it("keeps strict mode and the locks on it", () => {
        const backup = copy(backupOf({ padlock: { strict: true, strictPermanent: true, strictPermanentSince: 9, strictLockedBy: 5, strictLockedByName: "Ann", collarLockedTo: 6 } }));
        const result = recoverSave({ padlock: { strict: false } }, true, [backup]);
        expect(result.storage!.padlock).toEqual({ strict: true, strictPermanent: true, strictPermanentSince: 9, strictLockedBy: 5, strictLockedByName: "Ann", collarLockedTo: 6 });
    });

    it("keeps the most open choice of who may put padlocks", () => {
        const backup = copy(backupOf({ padlock: { putMinimumRole: "friend" } }));
        expect((recoverSave({ padlock: { putMinimumRole: "owner" } }, true, [backup]).storage!.padlock as Record<string, unknown>).putMinimumRole).toBe("friend");
        expect(recoverSave({ padlock: { putMinimumRole: "public" } }, true, [backup]).edited).toBe(false);
    });

    it("restores a removed save", () => {
        const result = recoverSave(null, true, [copy(backupOf(save()))]);
        expect(result.edited).toBe(true);
        expect((result.storage!.padlock as Record<string, unknown>).locks).toEqual(save().padlock.locks);
    });

    it("restores an unreadable save without calling it edited", () => {
        const result = recoverSave(null, false, [copy(backupOf(save()))]);
        expect(result.edited).toBe(false);
        expect(result.storage).not.toBeNull();
    });
});
