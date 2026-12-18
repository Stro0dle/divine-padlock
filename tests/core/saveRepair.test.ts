import { describe, expect, it } from "vitest";
import { repairLocks, repairSections } from "@/core/saveRepair";
import { buildPublicSnapshot } from "@/core/snapshot";
import { recoverSave } from "@/core/saveBackup";
import type { ModStorage } from "@/core/types";

const valid = () => ({
    version: "1.29.0",
    padlock: {
        enabled: true,
        putMinimumRole: "friend",
        locks: {
            ItemArms: {
                item: { name: "Armbinder", color: "#000", property: { Effect: [] } },
                owner: 7,
                placedAt: 100,
                baseLock: "OwnerPadlock",
                minimumRole: "lover",
                memberNumbers: [8, 9],
                note: "hi",
                unlockTime: "2026-12-20T10:00:00.000Z",
                penaltyMinutes: 30,
                soleKey: true,
                preventCheatCommands: true,
                hideTimer: true,
                combination: { type: "pin", hash: "abc", salt: "def", iterations: 1000 }
            }
        },
        synced: [{ groupNames: ["ItemArms", "ItemLegs"], soleKey: true }],
        profiles: [{ name: "P", combination: { type: "password", value: "x" }, opaque: true }]
    },
    ledger: { "9": { name: "A", seenAt: 1, padlocks: {} } },
    keyUses: [],
    remoteControl: { enabled: true, notifyOthers: false, connectMinimumRole: "owner", memberNumbers: [4] },
    misc: { language: "fr", showRoomIndicator: true }
});

const FIELDS = [
    ["padlock"], ["remoteControl"], ["misc"],
    ["padlock", "locks"], ["padlock", "synced"], ["padlock", "profiles"], ["padlock", "putMinimumRole"], ["padlock", "enabled"],
    ["padlock", "locks", "ItemArms", "item"], ["padlock", "locks", "ItemArms", "combination"], ["padlock", "locks", "ItemArms", "memberNumbers"],
    ["padlock", "locks", "ItemArms", "owner"], ["padlock", "locks", "ItemArms", "unlockTime"],
    ["padlock", "synced", "0", "groupNames"], ["padlock", "profiles", "0", "name"],
    ["remoteControl", "memberNumbers"], ["misc", "language"]
];
const REMOVES_LOCK = new Set(["padlock", "padlock.locks", "padlock.locks.ItemArms.item"]);
const JUNK: unknown[] = [null, 0, 1, "x", [], [null, 1, "x"], { a: { b: [] } }, true, NaN];

describe("repairSections", () => {
    it("leaves a valid save unchanged", () => {
        const storage = valid();
        repairSections(storage);
        expect(storage).toEqual(valid());
    });

    it("keeps a lock whose other fields are broken, made tighter", () => {
        const locks = repairLocks({
            ItemArms: {
                item: { name: "Armbinder" }, owner: "x", placedAt: NaN, baseLock: 3, minimumRole: "boss",
                memberNumbers: "8", note: {}, unlockTime: 5, penaltyMinutes: -1, soleKey: 1, opaque: "yes",
                combination: { type: "pin", hash: 1, salt: null, iterations: -5 }
            }
        });
        expect(locks).toEqual({
            ItemArms: { item: { name: "Armbinder" }, owner: 0, minimumRole: "owner", soleKey: true, combination: { type: "pin" } }
        });
    });

    it("drops entries without an item and bad group keys", () => {
        const raw = JSON.parse('{"__proto__":{"item":{"name":"A"}},"constructor":{"item":{"name":"A"}},"ItemArms":{"owner":1},"ItemLegs":{"item":{"name":"B"},"owner":2}}');
        expect(Object.keys(repairLocks(raw) ?? {})).toEqual(["ItemLegs"]);
    });

    it("merges backups whose lock fields are broken", () => {
        const broken = { locks: { ItemArms: { item: { name: "Armbinder" }, owner: 7, memberNumbers: "8", soleKey: 1 } } };
        const { storage } = recoverSave({ padlock: { locks: { ItemArms: { item: { name: "Armbinder" }, owner: 7, memberNumbers: [8] } } } }, true, [broken]);
        expect((storage?.padlock as { locks: Record<string, { soleKey?: boolean }> }).locks.ItemArms?.soleKey).toBe(true);
    });

    it.each(JUNK.map((value) => [value]))("survives %s in every field", (value) => {
        for (const path of FIELDS) {
            const storage = valid() as unknown as Record<string, unknown>;
            let target = storage;
            for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>;
            target[path[path.length - 1]!] = value;
            expect(() => repairSections(storage)).not.toThrow();
            expect(() => buildPublicSnapshot(storage as unknown as ModStorage, "1")).not.toThrow();
            const kept = (storage.padlock as { locks?: Record<string, unknown> }).locks?.ItemArms;
            if (!REMOVES_LOCK.has(path.join("."))) expect(kept, path.join(".")).toBeDefined();
        }
    });
});
