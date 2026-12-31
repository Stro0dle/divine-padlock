import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    padlock: {} as { settingsLockedBy?: number; lockedInteractions?: number },
    locked: true,
    hooks: new Map<string, (args: unknown[], next: (args: unknown[]) => unknown) => unknown>()
}));
vi.mock("@/storage", () => ({ modStorage: { padlock: state.padlock }, saveStorage: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn() } }));
vi.mock("@/sdk/pulse", () => ({ pulse: vi.fn() }));
vi.mock("@/sdk/hooks", () => ({ HookPriority: { OBSERVE: 0 }, hookOptional: (name: string, _: number, run: never) => state.hooks.set(name, run) }));
vi.mock("@/features/padlock/strict/ownerSettings", () => ({ playerSettingsLocked: () => state.locked }));
vi.mock("@/features/allowedInteractions", () => ({ setAllowedInteractions: (level: AllowedInteractions) => { Player.AllowedInteractions = level; } }));

import { keepLockedInteractions, registerInteractionsLock } from "@/features/padlock/strict/interactionsLock";

beforeEach(() => {
    state.locked = true;
    delete state.padlock.lockedInteractions;
    vi.stubGlobal("Player", { AllowedInteractions: 2 });
});

describe("allowed interactions under the owner's settings lock", () => {
    it("puts back a level changed outside the addon", () => {
        keepLockedInteractions();
        Player.AllowedInteractions = 5;
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(2);
    });

    it("lets go once the settings are unlocked", () => {
        keepLockedInteractions();
        state.locked = false;
        Player.AllowedInteractions = 5;
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(5);
        expect(state.padlock.lockedInteractions).toBeUndefined();
    });

    it("keeps the level set by the safeword", () => {
        keepLockedInteractions();
        registerInteractionsLock();
        state.hooks.get("ChatRoomSafewordRevert")!([], () => { Player.AllowedInteractions = 3; });
        keepLockedInteractions();
        expect(Player.AllowedInteractions).toBe(3);
    });
});
