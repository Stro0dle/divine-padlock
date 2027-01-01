import { beforeEach, describe, expect, it, vi } from "vitest";
import { BaseLock, KeyHolderRole, NO_RELATIONSHIP } from "@/core/roles";

const ME = 42;
const WEARER = 7;
const bond = { ...NO_RELATIONSHIP };
const entry = { owner: 9, baseLock: BaseLock.MISTRESS as BaseLock, minimumRole: KeyHolderRole.PUBLIC, memberNumbers: [] as number[], item: { name: "Rope" } };
vi.mock("@/storage", () => ({ modStorage: { padlock: {} }, storageOf: () => ({ padlock: { enabled: true, locks: { ItemArms: entry } } }) }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/clock", () => ({ eventTime: () => 0, trustedNow: () => 0 }));
vi.mock("@/features/padlock/relations", () => ({
    relationshipBetween: () => bond,
    relationshipWithPlayer: () => bond,
    baseLockChangeContext: () => ({ actorIsPadlockOwner: true })
}));

const { canUseBaseLockOn, hasKeyToPadlock } = await import("@/features/padlock/registry");
const wearer = { MemberNumber: WEARER } as Character;
const other = { MemberNumber: 8, CanInteract: () => true, IsPlayer: () => false } as unknown as Character;
let owned: string[] = [];
const canOpen = () => hasKeyToPadlock("ItemArms", Player, wearer);

beforeEach(() => {
    owned = [];
    Object.assign(bond, NO_RELATIONSHIP);
    Object.assign(entry, { owner: 9, baseLock: BaseLock.MISTRESS, memberNumbers: [] });
    vi.stubGlobal("Player", { MemberNumber: ME, CanInteract: () => true, IsPlayer: () => true });
    vi.stubGlobal("InventoryAvailable", (_: Character, name: string) => owned.includes(name));
});

describe("the Mistress base lock", () => {
    it("opens only with the Mistress key", () => {
        expect(canOpen()).toBe(false);
        owned = ["MistressPadlockKey"];
        expect(canOpen()).toBe(true);
    });

    it("leaves the other base locks alone", () => {
        entry.baseLock = BaseLock.EXCLUSIVE;
        expect(canOpen()).toBe(true);
    });

    it.each([["placed it", () => { entry.owner = ME; }], ["is listed", () => { entry.memberNumbers = [ME]; }], ["owns them", () => { bond.isOwner = true; }], ["is their lover", () => { bond.isLover = true; }]])("opens without the key for who %s", (_, arrange) => {
        arrange();
        expect(canOpen()).toBe(true);
    });

    it("trusts someone else's own check, their keys are unknown here", () => {
        expect(hasKeyToPadlock("ItemArms", other, wearer)).toBe(true);
    });

    it("can only be chosen by who has the padlock", () => {
        expect(canUseBaseLockOn(Player, wearer, ME, BaseLock.MISTRESS)).toBe(false);
        expect(canUseBaseLockOn(Player, wearer, ME, BaseLock.EXCLUSIVE)).toBe(true);
        owned = ["MistressPadlock"];
        expect(canUseBaseLockOn(Player, wearer, ME, BaseLock.MISTRESS)).toBe(true);
    });
});
