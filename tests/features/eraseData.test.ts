import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModStorage } from "@/core/types";

const DAY = 24 * 60 * 60_000;
const mocks = vi.hoisted(() => ({
    storage: { padlock: {} } as ModStorage,
    now: 1000 as number | null,
    beep: vi.fn(),
    erase: vi.fn(),
    push: vi.fn()
}));

vi.mock("@/storage", () => ({ modStorage: mocks.storage, saveStorage: vi.fn(), schedulePersist: vi.fn(), eraseStorage: mocks.erase, storageOf: () => mocks.storage }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ findCharacter: (member: number) => (member === 8 ? {} : undefined), nickname: () => "Alice" }));
vi.mock("@/sdk/messaging", () => ({ sendAction: vi.fn(), sendTextBeep: mocks.beep }));
vi.mock("@/ui/components/labels", () => ({ formatDateTime: String }));
vi.mock("@/features/padlock/clock", () => ({ trustedNow: () => mocks.now, eventTime: () => mocks.now }));
vi.mock("@/features/padlock/guards", () => ({ runInternal: (action: () => void) => action() }));
vi.mock("@/features/padlock/lockItem", () => ({ scheduleAppearancePush: mocks.push }));

const lock = (owner: number) => ({ owner, item: { name: "Cuffs" } });
const unlock = vi.fn();
const load = () => import("@/features/padlock/eraseData");

beforeEach(() => {
    vi.clearAllMocks();
    mocks.now = 1000;
    mocks.storage.padlock = { locks: { ItemArms: lock(7), ItemLegs: lock(8), ItemFeet: lock(42) } };
    vi.stubGlobal("Player", { MemberNumber: 42, Ownership: { MemberNumber: 9 }, GetDifficulty: () => 2 });
    vi.stubGlobal("InventoryUnlock", unlock);
});

describe("erasing with padlocks on", () => {
    it("tells the owner and the placers who aren't in the room, and opens nothing yet", async () => {
        const { askErase, eraseData } = await load();
        askErase();
        expect(mocks.storage.padlock.eraseAt).toBe(1000 + 3 * DAY);
        expect(mocks.beep.mock.calls.map(([member]) => member).sort()).toEqual([7, 9]);
        expect(eraseData()).toBe(false);
        expect(unlock).not.toHaveBeenCalled();
        expect(mocks.erase).not.toHaveBeenCalled();
    });

    it("keeps the first date when asked again or when strict mode comes on", async () => {
        const { askErase, playerEraseStep } = await load();
        askErase();
        mocks.storage.padlock.strict = true;
        mocks.now = 1000 + 3 * DAY - 1;
        askErase();
        expect(playerEraseStep()).toBe("waiting");
        mocks.now += 1;
        expect(playerEraseStep()).toBe("ready");
    });

    it("opens every padlock, then erases, once the wait is over", async () => {
        const { askErase, eraseData } = await load();
        askErase();
        mocks.now = 1000 + 3 * DAY;
        expect(eraseData()).toBe(true);
        expect(unlock).toHaveBeenCalledTimes(3);
        expect(mocks.erase).toHaveBeenCalledOnce();
    });

    it("is immediate on Regular difficulty, not in strict mode", async () => {
        vi.stubGlobal("Player", { MemberNumber: 42, GetDifficulty: () => 1 });
        const { eraseData } = await load();
        mocks.storage.padlock.strict = true;
        expect(eraseData()).toBe(false);
        delete mocks.storage.padlock.strict;
        expect(eraseData()).toBe(true);
    });

    it("is never possible in permanent strict mode, even ready or without a padlock", async () => {
        const { askErase, eraseData } = await load();
        for (const padlock of [{ locks: { ItemArms: lock(7) } }, { locks: { ItemArms: lock(7) }, eraseAt: 500 }, {}]) {
            mocks.storage.padlock = { ...padlock, strict: true, strictPermanent: true };
            askErase();
            expect(eraseData()).toBe(false);
        }
        expect(mocks.erase).not.toHaveBeenCalled();
        expect(mocks.beep).not.toHaveBeenCalled();
    });

    it("forgets the request once the last padlock comes off", async () => {
        const { askErase } = await load();
        const { removePadlockEntry } = await import("@/features/padlock/registry");
        askErase();
        for (const group of ["ItemArms", "ItemLegs"] as const) removePadlockEntry(group, { kind: "unlocked_timer" });
        expect(mocks.storage.padlock.eraseAt).toBeDefined();
        removePadlockEntry("ItemFeet", { kind: "unlocked_timer" });
        expect(mocks.storage.padlock.eraseAt).toBeUndefined();
    });
});
