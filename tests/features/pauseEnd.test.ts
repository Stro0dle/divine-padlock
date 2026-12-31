import { expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[]);
const cooldown = vi.hoisted(() => ({ active: false, recordTrigger: () => true }));
const watchdog = vi.hoisted(() => ({ tick: () => {} }));

vi.mock("@/sdk/pulse", () => ({ pulse: (run: () => void) => { watchdog.tick = run; } }));
vi.mock("@/storage", () => ({ modStorage: { padlock: { enabled: true, locks: {} } }, storageOf: () => null, saveStorage: vi.fn(), scheduleSave: vi.fn(), schedulePersist: vi.fn() }));
vi.mock("@/features/padlock/guards", () => ({ restoreCooldown: cooldown, runInternal: (fn: () => unknown) => fn(), isExternalContext: () => false, isSelfSyncSuppressed: () => false }));
vi.mock("@/features/padlock/lockItem", () => ({ scheduleAppearancePush: vi.fn() }));
vi.mock("@/features/padlock/announce", () => ({ announce: vi.fn(), repeated: () => "" }));
vi.mock("@/features/padlock/worn", () => ({ clothesChangedSince: () => true, putClothesBack: vi.fn() }));
vi.mock("@/features/padlock/enforcement/onlineTimer", () => ({ trackOnlineTime: vi.fn() }));
vi.mock("@/features/padlock/enforcement/padlockTimers", () => ({ expireTimers: vi.fn() }));
vi.mock("@/features/padlock/enforcement/pendingPadlocks", () => ({ registerPendingPadlocks: vi.fn() }));
vi.mock("@/features/padlock/enforcement/outfitLock", () => ({
    rememberProtectedClothes: () => calls.push("remember"),
    restoreProtectedClothes: () => calls.push("restore")
}));
vi.mock("@/features/padlock/clock", () => ({ eventTime: () => 0, trustedNow: () => 0 }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/sdk/messaging", () => ({ sendAction: vi.fn() }));
vi.mock("@/sdk/characters", () => ({ nickname: () => "Tester" }));

const { restoreOutfit, startWatchdog } = await import("@/features/padlock/enforcement/enforcement");

it("puts clothes back before remembering them when the pause ends", () => {
    Object.assign(globalThis, { document: { addEventListener: vi.fn() }, Player: { Appearance: [] }, CharacterRefresh: vi.fn(), ServerPlayerIsInChatRoom: () => true });
    startWatchdog();
    restoreOutfit({ appearance: [], pose: {} });
    cooldown.active = true;
    watchdog.tick();
    expect(calls).toEqual(["remember"]);
    cooldown.active = false;
    watchdog.tick();
    expect(calls).toEqual(["remember", "restore", "remember"]);
});
