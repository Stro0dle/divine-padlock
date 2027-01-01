import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModStorage } from "@/core/types";

const WEARER = 42;
const OWNER = 9;
type Handler = (data: unknown, sender: { memberNumber: number; name: string; character?: object }) => { result: string };
const mocks = vi.hoisted(() => ({
    storage: { padlock: {} } as ModStorage,
    handlers: new Map<string, unknown>(),
    ask: vi.fn(),
    sendPacket: vi.fn()
}));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/storage", () => ({ modStorage: mocks.storage, saveStorage: vi.fn(), storageOf: vi.fn(), unmarkPermanentStrict: vi.fn() }));
vi.mock("@/sdk/characters", () => ({ findCharacter: vi.fn(), nickname: () => "Name" }));
vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), onRequest: (name: string, _: unknown, handler: unknown) => mocks.handlers.set(name, handler), request: vi.fn(), sendAction: vi.fn(), sendLocal: vi.fn(), sendPacket: mocks.sendPacket }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: {} }));
vi.mock("@/features/padlock/clock", () => ({ trustedNow: () => 1000 }));
vi.mock("@/features/padlock/strict/consent", () => ({ askConsent: mocks.ask, awaitAnswer: vi.fn(), pendingAnswers: () => ({}) }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/strict/ownerAbsence", () => ({ ownerAbsent: () => false }));
vi.mock("@/features/padlock/keys/receipts", () => ({ noteOwnAction: vi.fn() }));
vi.mock("@/features/padlock/registry", () => ({ holdsKeyTo: vi.fn(), memberHoldsKeyTo: () => true, playerLockGroups: () => ["ItemArms"] }));
vi.mock("@/features/padlock/strict/strictMark", () => ({ markPermanentStrict: vi.fn() }));

const { registerStrictControl } = await import("@/features/padlock/strict/strict");
let fullCollar = true;

async function send(action: string, memberNumber = OWNER): Promise<string> {
    const { result } = (mocks.handlers.get("strictControl") as Handler)({ action }, { memberNumber, name: "Name", character: {} });
    await new Promise((resolve) => setTimeout(resolve));
    return result;
}

beforeEach(() => {
    fullCollar = true;
    vi.stubGlobal("CommandCombine", vi.fn());
    vi.stubGlobal("Player", { MemberNumber: WEARER, IsOwnedByMemberNumber: (member: number) => member === OWNER, IsFullyOwned: () => fullCollar });
    mocks.ask.mockReset().mockResolvedValue(true);
    mocks.storage.padlock = { strict: true, strictSince: 5, strictPermanent: true, strictPermanentSince: 5 };
    registerStrictControl();
});

describe("lifting the permanent mode", () => {
    it("happens only once the wearer accepts, and strict mode stays on", async () => {
        expect(await send("unpermanent")).toBe("pending");
        expect(mocks.ask).toHaveBeenCalledOnce();
        expect(mocks.storage.padlock).toEqual({ strict: true, strictSince: 5 });
    });

    it("does nothing when the wearer refuses", async () => {
        mocks.ask.mockResolvedValue(false);
        expect(await send("unpermanent")).toBe("pending");
        expect(mocks.storage.padlock.strictPermanent).toBe(true);
        expect(mocks.sendPacket).toHaveBeenLastCalledWith("strictAnswer", { action: "unpermanent", accepted: false }, OWNER);
    });

    it("can't be asked from another room, where the answer would be lost", () => {
        const handler = mocks.handlers.get("strictControl") as Handler;
        expect(handler({ action: "unpermanent" }, { memberNumber: OWNER, name: "Name" }).result).toBe("refused");
        expect(mocks.ask).not.toHaveBeenCalled();
    });

    it("can't be asked by a trial owner or a keyholder", async () => {
        expect(await send("unpermanent", 7)).toBe("refused");
        fullCollar = false;
        expect(await send("unpermanent")).toBe("refused");
        expect(mocks.ask).not.toHaveBeenCalled();
    });
});

it("nobody else can turn the permanent mode on", async () => {
    mocks.storage.padlock = { strict: true, strictSince: 5 };
    expect(await send("permanent")).toBe("refused");
    expect(mocks.storage.padlock.strictPermanent).toBeUndefined();
});
