import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Hook = (args: any[], next: (args: any[]) => any) => any;
const hooks = new Map<string, Hook>();

vi.mock("@/utils/hooks", () => ({
    HookPriority: { TOP: 0, OVERRIDE_BEHAVIOR: 1, ADD_BEHAVIOR: 2 },
    hook: (name: string, _priority: number, callback: Hook) => hooks.set(name, callback),
    hookOptional: (name: string, _priority: number, callback: Hook) => {
        hooks.set(name, callback);
        return true;
    }
}));
vi.mock("@/features/remoteControl/state", () => ({ remoteControlState: { interacting: false } }));
vi.mock("@/storage", () => ({
    modStorage: { padlock: { enabled: true } },
    storageOf: () => ({ padlock: { enabled: true, locks: { ItemArms: {} } } })
}));
vi.mock("@/features/padlock/enforcement", () => ({ scheduleRestore: vi.fn() }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/guards", () => ({
    hadRecentTrustedClick: () => true,
    installTrustedClickTracker: vi.fn(),
    isExternalContext: () => true,
    notifyBypassAttempt: vi.fn(),
    restoreCooldown: { active: false },
    safewordAction: { run: (fn: () => unknown) => fn() }
}));
vi.mock("@/features/padlock/registry", () => ({
    getPadlockSettings: () => ({ preventCheatButtons: true, item: { name: "LeatherCuffs" } }),
    canRemovePadlock: () => false,
    playerLockGroups: () => ["ItemArms"]
}));
vi.mock("@/sdk/characters", () => ({ findCharacter: () => null, nickname: () => "Tester" }));
vi.mock("@/sdk/messaging", () => ({ sendAction: vi.fn() }));

const { registerAntiCheat } = await import("@/features/padlock/antiCheat");
const { notifyBypassAttempt } = await import("@/features/padlock/guards");

/** A restrained player (cannot interact) wearing a protected padlock on ItemArms, in a chat room. */
const player = { IsPlayer: () => true, CanInteract: () => false, MemberNumber: 1 };

describe("external wardrobe guard", () => {
    beforeAll(() => {
        Object.assign(globalThis, {
            Player: player,
            ServerPlayerIsInChatRoom: () => true,
            InventoryGet: () => ({ Asset: { Name: "Previous" } })
        });
        registerAntiCheat();
    });
    beforeEach(() => vi.mocked(notifyBypassAttempt).mockClear());

    const wear = (group: string) => {
        const next = vi.fn(() => "worn");
        const result = hooks.get("InventoryWear")!([player, "Asset", group], next);
        return { next, result };
    };

    it.each(["HairAccessory2", "TailStraps", "Wings"])("lets mods like BCAR animate %s", (group) => {
        const { next, result } = wear(group);
        expect(next).toHaveBeenCalledOnce();
        expect(result).toBe("worn");
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
    });

    it("still blocks other wardrobe changes while restrained", () => {
        const { next } = wear("Cloth");
        expect(next).not.toHaveBeenCalled();
        expect(notifyBypassAttempt).toHaveBeenCalledWith("external wardrobe button", player);
    });
});
