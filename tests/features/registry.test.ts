import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_RELATIONSHIP, PutRole } from "@/core/roles";

const storage = vi.hoisted(() => ({ padlock: {} as Record<string, unknown> }));
const relations = vi.hoisted(() => ({ current: {} as Record<string, boolean> }));
const relationship = () => ({ ...NO_RELATIONSHIP, ...relations.current });

vi.mock("@/storage", () => ({ modStorage: storage, storageOf: () => storage }));
vi.mock("@/features/padlock/clock", () => ({ eventTime: () => 0, trustedNow: () => 0 }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/relations", () => ({ baseLockChangeContext: vi.fn(), relationshipBetween: relationship, relationshipWithPlayer: relationship }));

const { outfitLockedFor, playerOutfitLockedFor } = await import("@/features/padlock/registry");

const someone = {} as Character;
const locked = (relation: Record<string, boolean>) => {
    relations.current = relation;
    const result = outfitLockedFor(someone, someone);
    expect(playerOutfitLockedFor(1)).toBe(result);
    return result;
};

describe("Block changing clothes", () => {
    beforeEach(() => {
        Object.assign(globalThis, { Player: someone });
        storage.padlock = { enabled: true, clothChangesOff: true, locks: { ItemArms: {} } };
    });

    it("by default only holds the wearer", () => {
        expect(locked({ isSelf: true })).toBe(true);
        expect(locked({})).toBe(false);
    });

    it("holds everyone below the chosen role", () => {
        storage.padlock.clothesRole = PutRole.LOVER;
        expect(locked({ isWhitelisted: true })).toBe(true);
        expect(locked({ isLover: true })).toBe(false);
        expect(locked({ isOwner: true })).toBe(false);
        expect(locked({ isSelf: true })).toBe(true);
    });

    it.each([["no padlock", { locks: {} }], ["option off", { clothChangesOff: undefined }], ["padlocks off", { enabled: false }]])("%s: holds nobody", (_name, change) => {
        Object.assign(storage.padlock, change);
        expect(locked({ isSelf: true })).toBe(false);
    });
});
