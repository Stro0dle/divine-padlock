import { beforeEach, describe, expect, it, vi } from "vitest";
import { BaseLock, canUseBaseLock, KeyHolderRole, hasKeyByRole } from "@/core/roles";

const entry = { owner: 7, baseLock: BaseLock.LOVERS as BaseLock };
vi.mock("@/sdk/hooks", () => ({ debounce: () => ({ schedule: vi.fn() }) }));
vi.mock("@/features/padlock/guards", () => ({ runInternal: vi.fn(), suppressSelfSync: vi.fn() }));
vi.mock("@/features/padlock/marker", () => ({ mark: vi.fn() }));
vi.mock("@/features/padlock/registry", () => ({ detachFromSync: () => entry, getPadlockSettings: vi.fn(), getSavedItemData: vi.fn(), playerLocks: () => ({}) }));

const { ensureValidatedLock } = await import("@/features/padlock/lockItem");
const { baseLockContextWithPlayer, relationshipWithPlayer, wearerLockState, wornLockOn } = await import("@/features/padlock/relations");

const AFC_LOVER = 7;
let bcLovers: number[] = [];
let afcLovers: { memberNumber: number }[] = [];

beforeEach(() => {
    bcLovers = [];
    afcLovers = [{ memberNumber: AFC_LOVER }];
    entry.baseLock = BaseLock.LOVERS;
    vi.stubGlobal("Player", {
        IsPlayer: () => true, MemberNumber: 42, FriendList: [], WhiteList: [],
        get OnlineSharedSettings() { return { AFC: { lovers: afcLovers } }; },
        GetLoversNumbers: () => bcLovers,
        IsLoverOfMemberNumber: (member: number) => bcLovers.includes(member),
        IsInFamilyOfMemberNumber: () => false,
        IsOwnedByMemberNumber: () => false
    });
    // BC drops a Lovers padlock whose member isn't a lover it knows.
    vi.stubGlobal("ValidationSanitizeLock", (_: Character, item: Item) => {
        const property = item.Property!;
        if (property.LockedBy === "LoversPadlock" && !bcLovers.includes(property.LockMemberNumber as number)) delete property.LockedBy;
    });
});

describe("a Lovers padlock from an AFC lover", () => {
    it("may be chosen and opened by them", () => {
        expect(canUseBaseLock(BaseLock.LOVERS, baseLockContextWithPlayer(AFC_LOVER, AFC_LOVER))).toBe(true);
        expect(hasKeyByRole(KeyHolderRole.LOVER, relationshipWithPlayer(AFC_LOVER))).toBe(true);
        expect(canUseBaseLock(BaseLock.LOVERS, baseLockContextWithPlayer(8, 8))).toBe(false);
    });

    it("stays a Lovers padlock in the settings, worn as one BC accepts from them", () => {
        const item = { Property: {} } as Item;
        expect(ensureValidatedLock(item, "ItemArms", AFC_LOVER, BaseLock.LOVERS)).toBe(BaseLock.LOVERS);
        expect(item.Property).toMatchObject({ LockedBy: "ExclusivePadlock", LockMemberNumber: AFC_LOVER });
        expect(entry.baseLock).toBe(BaseLock.LOVERS);
    });

    it("changes nothing for BC lovers alone, and falls back without any lover", () => {
        afcLovers = [];
        bcLovers = [8];
        expect(wornLockOn(Player, BaseLock.LOVERS)).toBe(BaseLock.LOVERS);
        bcLovers = [];
        expect(ensureValidatedLock({ Property: {} } as Item, "ItemArms", AFC_LOVER, BaseLock.LOVERS)).toBe(BaseLock.EXCLUSIVE);
    });

    it("isn't offered on someone whose version doesn't know it", () => {
        const wearer = (version: string) => ({ ...Player, IsPlayer: () => false, UltimatePadlock: { version } }) as unknown as Character;
        expect(wearerLockState(wearer("1.30.0")).hasAfcLovers).toBe(false);
        expect(wearerLockState(wearer("1.31.0-dev")).hasAfcLovers).toBe(true);
    });
});
