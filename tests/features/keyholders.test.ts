import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PadlockEvent } from "@/core/eventLog";
import type { LedgerState } from "@/core/ledger";

const mocks = vi.hoisted(() => ({
    storage: { ledger: {} as LedgerState },
    observe: undefined as ((wearer: Character) => void) | undefined,
    tick: undefined as (() => void) | undefined,
    log: [] as PadlockEvent[] | null,
    start: 0,
    answer: { ok: false } as { ok: boolean; data?: { used?: boolean } },
    autoRelock: vi.fn()
}));

vi.mock("@/storage", () => ({
    modStorage: mocks.storage,
    onRemoteStorage: (callback: (wearer: Character) => void) => { mocks.observe = callback; },
    schedulePersist: vi.fn()
}));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ findCharacter: () => undefined, nickname: () => "Alice" }));
vi.mock("@/sdk/messaging", () => ({ request: async () => mocks.answer, sendLocal: vi.fn() }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: {} }));
vi.mock("@/sdk/hooks", () => ({ hook: vi.fn(), hookOptional: vi.fn(), HookPriority: { OBSERVE: 0 } }));
vi.mock("@/features/padlock/clock", () => ({ eventTime: () => 10_000 }));
vi.mock("@/features/padlock/registry", () => ({ getPadlockSettings: vi.fn(), holdsKeyTo: () => true }));
vi.mock("@/features/padlock/keys/receipts", () => ({ noteOpened: vi.fn() }));
vi.mock("@/features/padlock/strict/strictMark", () => ({ hasPermanentStrictMark: () => false }));
vi.mock("@/features/padlock/keys/wearerRequests", () => ({ fetchLogAnswer: async () => ({ log: mocks.log, start: mocks.start }), registerWearerRequests: vi.fn(), KEY_USE_REQUEST: "keyUse", PING_REQUEST: "ping" }));
vi.mock("@/features/padlock/keys/relock", () => ({ autoRelock: mocks.autoRelock, lookOf: vi.fn() }));

const padlock = { item: "Cuffs", seenAt: 5000, placedBy: 7, config: {} };
const wearer = {
    MemberNumber: 42,
    IsPlayer: () => false,
    IsOwnedByCharacter: () => false,
    UltimatePadlock: { padlock: { enabled: true, locks: {} } }
} as unknown as Character;
const openedByOther: PadlockEvent = { t: 6000, kind: "unlocked_key", group: "ItemArms", by: 99 };

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const relocked = () => mocks.autoRelock.mock.calls.flatMap(([, padlocks]) => padlocks);

beforeEach(async () => {
    vi.stubGlobal("Player", { MemberNumber: 7 });
    vi.stubGlobal("CharacterNickname", () => "Alice");
    vi.stubGlobal("AssetGet", () => ({}));
    vi.stubGlobal("ChatRoomCharacter", [wearer]);
    vi.stubGlobal("ServerPlayerIsInChatRoom", () => true);
    vi.stubGlobal("setInterval", (callback: () => void) => { mocks.tick = callback; });
    (await import("@/features/padlock/keys/keyholders")).startKeyholderProtection();
    mocks.autoRelock.mockClear();
    mocks.storage.ledger = { "42": { name: "Alice", seenAt: 5000, padlocks: { ItemArms: padlock } } };
    mocks.log = [openedByOther];
    mocks.start = 0;
    mocks.answer = { ok: false };
});

describe("a padlock gone when the placer sees the wearer again", () => {
    it("stays off when the wearer erased their data", async () => {
        mocks.log = [];
        mocks.start = Number.MAX_SAFE_INTEGER;
        mocks.observe!(wearer);
        await settled();
        expect(relocked()).toEqual([]);
        expect(mocks.storage.ledger).toEqual({});
    });

    it("is put back when the log goes back to before the padlock was seen", async () => {
        mocks.log = [];
        mocks.storage.ledger["42"].padlocks.ItemArms = { ...padlock, seenAt: 500_000 };
        mocks.start = 400_000;
        mocks.observe!(wearer);
        await settled();
        expect(relocked()).toHaveLength(1);
    });

    it("stays off when someone else opened it and can't be reached", async () => {
        mocks.observe!(wearer);
        await settled();
        expect(relocked()).toEqual([]);
        expect(mocks.storage.ledger).toEqual({});
    });

    it("is put back when the named keyholder denies it, or nobody opened it", async () => {
        mocks.answer = { ok: true, data: { used: false } };
        mocks.observe!(wearer);
        await settled();
        expect(relocked()).toHaveLength(1);
        expect(mocks.storage.ledger["42"].lost?.ItemArms).toEqual(padlock);

        mocks.log = [];
        mocks.tick!();
        await settled();
        expect(relocked()).toHaveLength(2);
    });

    it("waits for the wearer's log before deciding", async () => {
        mocks.log = null;
        mocks.observe!(wearer);
        await settled();
        expect(relocked()).toEqual([]);
        expect(mocks.storage.ledger["42"].lost?.ItemArms).toEqual(padlock);
    });

    it("stays off while the wearer's addon is missing", async () => {
        vi.stubGlobal("ChatRoomCharacter", [{ ...wearer, UltimatePadlock: undefined }]);
        mocks.tick!();
        await settled();
        expect(relocked()).toEqual([]);
    });

    it("is forgotten when an older version had already marked it lost", async () => {
        mocks.storage.ledger = { "42": { name: "Alice", seenAt: 5000, padlocks: {}, lost: { ItemArms: padlock } } };
        mocks.tick!();
        await settled();
        expect(relocked()).toEqual([]);
        expect(mocks.storage.ledger).toEqual({});
    });
});
