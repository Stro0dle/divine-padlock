import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Hook = (args: any[], next: (args: any[]) => any) => any;
const hooks = new Map<string, Hook>();

vi.mock("@/sdk/hooks", () => ({
    HookPriority: { OBSERVE: 0, OVERRIDE_BEHAVIOR: 1 },
    hook: (name: string, _priority: number, callback: Hook) => hooks.set(name, callback),
    hookOptional: (name: string, _priority: number, callback: Hook) => {
        hooks.set(name, callback);
        return true;
    }
}));
const padlock: Record<string, unknown> = {};
vi.mock("@/storage", () => ({
    modStorage: { padlock },
    onRemoteStorage: vi.fn(),
    saveStorage: vi.fn(),
    schedulePersist: vi.fn(),
    storageOf: () => null
}));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ findCharacter: () => undefined, nickname: () => "Tester" }));
vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), onRequest: vi.fn(), request: vi.fn(), sendAction: vi.fn(), sendPacket: vi.fn() }));
vi.mock("@/sdk/ui/modal", () => ({ closeModal: vi.fn(), showModal: vi.fn() }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));

const { registerCollarLock } = await import("@/features/padlock/strict/collarLock");
const { toasts } = await import("@/sdk/ui/toasts");

const OWNER = 200;
const SUB = 300;
const player = {
    MemberNumber: 100,
    IsPlayer: () => true,
    IsOwnedByMemberNumber: (member: number) => member === OWNER,
    IsFullyOwned: () => true
};

const send = (data: object, next = vi.fn()) => {
    hooks.get("ServerSend")!(["AccountOwnership", data], next);
    return next;
};

beforeAll(() => {
    Object.assign(globalThis, { Player: player });
    padlock.collarLockedTo = OWNER;
    registerCollarLock();
});

beforeEach(() => {
    vi.mocked(toasts.error).mockClear();
    padlock.collarLockedTo = OWNER;
    padlock.collarLockedSubs = [SUB];
});

describe("collar lock, wearer side", () => {
    it("blocks the wearer's break", () => {
        expect(send({ MemberNumber: OWNER, Action: "Break" })).not.toHaveBeenCalled();
        const next = vi.fn();
        hooks.get("CharacterClearOwnership")!([player], next);
        expect(next).not.toHaveBeenCalled();
        expect(toasts.error).toHaveBeenCalledTimes(2);
    });

    it("lets the server end it, without a refusal toast", () => {
        const inner = vi.fn();
        const next = vi.fn(() => send({ MemberNumber: OWNER, Action: "Break" }, inner));
        hooks.get("CharacterClearOwnership")!([player, false], next);
        expect(next).toHaveBeenCalledOnce();
        expect(inner).toHaveBeenCalledOnce();
        expect(toasts.error).not.toHaveBeenCalled();
    });

    it("does nothing once off", () => {
        delete padlock.collarLockedTo;
        expect(send({ MemberNumber: OWNER, Action: "Break" })).toHaveBeenCalledOnce();
    });
});

describe("collar lock, owner side", () => {
    it("blocks releasing a locked sub only", () => {
        expect(send({ MemberNumber: SUB, Action: "Release" })).not.toHaveBeenCalled();
        expect(send({ MemberNumber: 400, Action: "Release" })).toHaveBeenCalledOnce();
    });
});
