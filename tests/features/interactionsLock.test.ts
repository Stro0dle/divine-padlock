import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_RELATIONSHIP, PutRole } from "@/core/roles";
import type { ModStorage } from "@/core/types";

type Handler = (data: unknown, sender: { memberNumber: number; name: string; character?: unknown }) => unknown;
const state = vi.hoisted(() => ({
    padlock: {} as ModStorage["padlock"],
    settingsLocked: false,
    wearer: { isOwned: true, hasLovers: true },
    hooks: new Map<string, (args: unknown[], next: (args: unknown[]) => unknown) => unknown>(),
    handlers: new Map<string, Handler>(),
    answer: undefined as ((accepted: boolean) => void) | undefined,
    send: vi.fn()
}));
vi.mock("@/storage", () => ({ modStorage: { padlock: state.padlock }, saveStorage: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn() } }));
vi.mock("@/sdk/pulse", () => ({ pulse: vi.fn() }));
vi.mock("@/sdk/characters", () => ({ memberName: () => "X", nickname: () => "X" }));
vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), onRequest: (name: string, _: unknown, run: Handler) => state.handlers.set(name, run), sendPacket: state.send }));
vi.mock("@/sdk/hooks", () => ({ HookPriority: { OBSERVE: 0 }, hookOptional: (name: string, _: number, run: never) => state.hooks.set(name, run) }));
vi.mock("@/features/padlock/chatNotice", () => ({ chatNotice: vi.fn() }));
vi.mock("@/features/padlock/strict/consent", () => ({
    pendingAnswers: () => ({ settle: vi.fn() }),
    requestConsent: vi.fn(),
    askConsent: () => new Promise<boolean>((resolve) => { state.answer = resolve; })
}));
vi.mock("@/features/padlock/relations", () => ({
    wearerLockState: () => state.wearer,
    relationshipWithPlayer: (member: number) => ({ ...NO_RELATIONSHIP, isOwner: member === 1, isLover: member === 2 })
}));
vi.mock("@/features/padlock/strict/ownerSettings", () => ({ playerSettingsLocked: () => state.settingsLocked }));
vi.mock("@/features/allowedInteractions", () => ({ setAllowedInteractions: (level: AllowedInteractions) => { Player.AllowedInteractions = level; } }));

import { keepLockedInteractions, registerInteractionsLock } from "@/features/padlock/strict/interactionsLock";

const OWNER = 1;
const LOVER = 2;
const ask = (member: number, level: unknown) => state.handlers.get("interactionLevel")!({ level }, { memberNumber: member, name: "X", character: { MemberNumber: member } });

beforeEach(() => {
    state.settingsLocked = false;
    state.wearer = { isOwned: true, hasLovers: true };
    for (const key of Object.keys(state.padlock) as (keyof ModStorage["padlock"])[]) delete state.padlock[key];
    state.send.mockClear();
    vi.stubGlobal("Player", { MemberNumber: 42, AllowedInteractions: 2 });
    registerInteractionsLock();
});

describe.each(["its own lock", "the owner's settings lock"])("allowed interactions under %s", (kind) => {
    const lock = (on: boolean) => {
        if (kind === "its own lock") state.padlock.interactionsLocked = on;
        else state.settingsLocked = on;
    };

    it("puts back a level changed outside the addon, until unlocked", () => {
        lock(true);
        keepLockedInteractions();
        Player.AllowedInteractions = 5;
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(2);
        lock(false);
        Player.AllowedInteractions = 5;
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(5);
        expect(state.padlock.lockedInteractions).toBeUndefined();
    });

    it("keeps the level set by the safeword", () => {
        lock(true);
        keepLockedInteractions();
        state.hooks.get("ChatRoomSafewordRevert")!([], () => { Player.AllowedInteractions = 3; });
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(3);
    });
});

describe("the lock", () => {
    it("lets go when nobody could interact anymore", () => {
        Object.assign(state.padlock, { interactionsLocked: true, lockedInteractions: 5, blockedBy: { interactions: { member: OWNER, name: "X" } } });
        Player.AllowedInteractions = 5;
        keepLockedInteractions();
        expect(state.padlock.interactionsLocked).toBe(true);
        state.wearer = { isOwned: false, hasLovers: true };
        keepLockedInteractions();
        expect(state.padlock).toEqual({});
    });
});

describe("level requests", () => {
    it("applies the owner's level at once, and holds it", () => {
        state.padlock.interactionsLocked = true;
        keepLockedInteractions();
        expect(ask(OWNER, 5)).toEqual({ result: "ok" });
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(5);
    });

    it("refuses \"owner only\" from anyone else, and bad levels from everyone", () => {
        state.padlock.interactionsRole = PutRole.PUBLIC;
        expect(ask(LOVER, 5)).toEqual({ result: "refused" });
        expect(ask(OWNER, 6)).toEqual({ result: "refused" });
        expect(Player.AllowedInteractions).toBe(2);
    });

    it("waits for the wearer, then checks again", async () => {
        state.padlock.interactionsRole = PutRole.LOVER;
        expect(ask(LOVER, 4)).toEqual({ result: "pending" });
        expect(ask(LOVER, 3)).toEqual({ result: "refused" });
        expect(Player.AllowedInteractions).toBe(2);
        state.answer!(true);
        await vi.waitFor(() => expect(state.send).toHaveBeenCalledWith("interactionLevelAnswer", { level: 4, accepted: true }, LOVER));
        expect(Player.AllowedInteractions).toBe(4);

        expect(ask(LOVER, 3)).toEqual({ result: "pending" });
        state.settingsLocked = true;
        state.answer!(true);
        await vi.waitFor(() => expect(state.send).toHaveBeenCalledWith("interactionLevelAnswer", { level: 3, accepted: false }, LOVER));
        expect(Player.AllowedInteractions).toBe(4);
    });
});
