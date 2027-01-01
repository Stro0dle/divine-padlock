import { beforeAll, describe, expect, it, vi } from "vitest";
import { SAVE_BACKUP_KEY, SAVE_KEY, STRICT_MARK_KEY, STRICT_MARK_VALUE } from "@/config";

vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), sendPacket: vi.fn() }));
vi.mock("@/sdk/hooks", () => ({
    HookPriority: { OBSERVE: 0 },
    hook: vi.fn(),
    debounce: () => ({ schedule: vi.fn(), cancel: vi.fn(), flush: vi.fn() })
}));

const local = new Map<string, string>([[`Vq7Lb${(4242).toString(36)}`, "old local copy"]]);
const player = {
    MemberNumber: 4242,
    AssetFamily: "Female3DCG",
    ExtensionSettings: { [SAVE_BACKUP_KEY]: "old copy" } as Record<string, unknown>,
    OnlineSettings: {} as Record<string, unknown>,
    OnlineSharedSettings: { [STRICT_MARK_KEY]: "permanent" } as Record<string, unknown>
};

beforeAll(() => {
    Object.assign(globalThis, {
        Player: player,
        LZString: {
            compressToBase64: (text: string) => Buffer.from(text).toString("base64"),
            decompressFromBase64: (text: string) => Buffer.from(text, "base64").toString()
        },
        localStorage: {
            getItem: (key: string) => local.get(key) ?? null,
            setItem: (key: string, value: string) => local.set(key, value),
            removeItem: (key: string) => local.delete(key)
        },
        ServerPlayerExtensionSettingsSync: vi.fn(),
        ServerAccountUpdate: { QueueData: vi.fn() },
        ServerPlayerIsInChatRoom: () => false
    });
});

describe("storage copies", () => {
    it("keeps one backup, in OnlineSettings", async () => {
        const storage = await import("@/storage");
        storage.loadStorage();
        expect(local.size).toBe(0);
        expect(player.ExtensionSettings[SAVE_BACKUP_KEY]).toBeNull();
        expect(typeof player.OnlineSettings[SAVE_BACKUP_KEY]).toBe("string");
        player.OnlineSettings[SAVE_BACKUP_KEY] = "edited";
        player.ExtensionSettings[SAVE_BACKUP_KEY] = "edited";
        expect(storage.keepSavedValue()).toBe(true);
        expect(player.OnlineSettings[SAVE_BACKUP_KEY]).toBe(storage.lastBackupValue());
        expect(player.ExtensionSettings[SAVE_BACKUP_KEY]).toBe("edited");
        player.ExtensionSettings[SAVE_BACKUP_KEY] = null;
    });

    it("ends the old permanent mode everywhere, and keeps the confirmed one", async () => {
        const storage = await import("@/storage");
        expect(player.OnlineSharedSettings).not.toHaveProperty(STRICT_MARK_KEY);
        Object.assign(storage.modStorage.padlock, { strict: true, strictSince: 5, strictPermanent: true });
        storage.saveStorage();
        await Promise.resolve();
        storage.loadStorage();
        expect(storage.modStorage.padlock).toMatchObject({ strict: true, strictSince: 5 });
        expect(storage.modStorage.padlock.strictPermanent).toBeUndefined();
        storage.loadStorage();
        expect(storage.modStorage.padlock.strictPermanent).toBeUndefined();

        player.OnlineSharedSettings[STRICT_MARK_KEY] = STRICT_MARK_VALUE;
        storage.loadStorage();
        expect(storage.modStorage.padlock.strictPermanent).toBe(true);
        storage.loadStorage();
        expect(storage.modStorage.padlock.strictPermanent).toBe(true);
        expect(player.OnlineSharedSettings[STRICT_MARK_KEY]).toBe(STRICT_MARK_VALUE);
    });

    it("preserves hidden-friend settings through an account save and reload", async () => {
        const storage = await import("@/storage");
        const options = { hideFriends: true, visibleFriends: [100, 200], blockedBy: { friends: { member: 300, name: "Owner" } } };
        Object.assign(storage.modStorage.padlock, options);
        storage.saveStorage();
        await Promise.resolve();
        storage.modStorage.padlock.visibleFriends = [];
        delete storage.modStorage.padlock.hideFriends;
        storage.loadStorage();
        expect(storage.modStorage.padlock).toMatchObject(options);
    });

    it("targets the friend list exceptions to the owner, never the room", async () => {
        const storage = await import("@/storage");
        const { sendPacket } = await import("@/sdk/messaging");
        const send = vi.mocked(sendPacket);
        send.mockClear();
        Object.assign(storage.modStorage.padlock, { visibleFriends: [100, 200] });
        storage.saveStorage();
        await Promise.resolve();
        vi.stubGlobal("ServerPlayerIsInChatRoom", () => true);
        vi.stubGlobal("ChatRoomCharacter", [{ MemberNumber: 300 }]);
        vi.stubGlobal("Player", { ...player, Ownership: { MemberNumber: 300 }, IsOwnedByMemberNumber: (id: number) => id === 300 });
        try {
            storage.loadStorage();
            const packets = send.mock.calls.filter(([name]) => name === "syncStorage");
            expect(packets).toHaveLength(2);
            expect(packets[0][2]).toBeUndefined();
            expect(JSON.stringify(packets[0][1])).not.toContain("visibleFriends");
            expect(packets[1][2]).toBe(300);
            expect(packets[1][1]).toMatchObject({ storage: { padlock: { visibleFriends: [100, 200] } } });
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("erase clears every copy and writes nothing afterwards", async () => {
        const storage = await import("@/storage");
        storage.modStorage.padlock.profiles = [{ name: "Night" }];
        storage.modStorage.padlock.log = [{ t: 1000, kind: "locked", group: "ItemArms", by: 7 }];
        storage.modStorage.padlock.eraseAt = 5000;
        storage.saveStorage();
        await Promise.resolve();
        expect(typeof player.ExtensionSettings[SAVE_KEY]).toBe("string");
        expect(typeof player.OnlineSettings[SAVE_BACKUP_KEY]).toBe("string");

        local.set(`Vq7Lu${(4242).toString(36)}`, "unreadable copy");
        storage.eraseStorage();
        expect(player.ExtensionSettings[SAVE_KEY]).toBeNull();
        expect(player.ExtensionSettings[SAVE_BACKUP_KEY]).toBeNull();
        expect(player.OnlineSettings).not.toHaveProperty(SAVE_BACKUP_KEY);
        expect(player.OnlineSharedSettings).not.toHaveProperty(STRICT_MARK_KEY);
        expect(local.size).toBe(0);
        expect(storage.modStorage.padlock).toEqual({});

        storage.modStorage.padlock.profiles = [{ name: "Again" }];
        storage.saveStorage();
        storage.repairSave();
        await Promise.resolve();
        expect(player.ExtensionSettings[SAVE_KEY]).toBeNull();
        expect(local.size).toBe(0);
    });
});
