import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModalOptions } from "@/sdk/ui/modal";

type Lock = { owner: number; placedAt: number; soleKey?: boolean };
const locks: Record<string, Lock> = {};
const showModal = vi.fn<(options: ModalOptions) => void>();
const sendAction = vi.fn();
const sendPacket = vi.fn();
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ itemDisplayName: () => "Rope", nickname: () => "Name" }));
vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), sendAction, sendPacket }));
vi.mock("@/sdk/ui/modal", () => ({ showModal }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: {} }));
vi.mock("@/features/padlock/registry", () => ({ playerLocks: () => locks, getPadlockSettings: (_: Character, group: string) => locks[group] }));
vi.mock("@/features/padlock/network/actions", () => ({ applyPlayerUpdate: async (group: string, update: Partial<Lock>) => void Object.assign(locks[group]!, update) }));

const REMI = 8;
const AKI = 9;
let askSoleKeyConsent: typeof import("@/features/padlock/keys/soleKey").askSoleKeyConsent;

async function ask(member: number, group: string): Promise<void> {
    locks[group] = { owner: member, placedAt: 1 };
    askSoleKeyConsent({ MemberNumber: member } as Character, [group as AssetGroupItemName]);
    await vi.advanceTimersByTimeAsync(0);
}

async function press(index: number): Promise<void> {
    showModal.mock.lastCall![0].buttons![index]!.onClick?.();
    await vi.advanceTimersByTimeAsync(0);
}

beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.clearAllMocks();
    for (const group of Object.keys(locks)) delete locks[group];
    vi.stubGlobal("Player", { MemberNumber: 42 });
    vi.stubGlobal("InventoryGet", () => null);
    ({ askSoleKeyConsent } = await import("@/features/padlock/keys/soleKey"));
});
afterEach(() => vi.useRealTimers());

describe("single key requests", () => {
    it("don't ask again for 10 minutes after a yes, and tell the room only once", async () => {
        await ask(REMI, "ItemArms");
        expect(locks.ItemArms!.soleKey).toBeUndefined();
        await press(1);
        await ask(REMI, "ItemLegs");
        expect(showModal).toHaveBeenCalledTimes(1);
        expect(locks.ItemLegs!.soleKey).toBe(true);
        expect(sendAction).toHaveBeenCalledTimes(1);
    });

    it("ask again once the 10 minutes are over", async () => {
        await ask(REMI, "ItemArms");
        await press(1);
        vi.advanceTimersByTime(10 * 60_000);
        await ask(REMI, "ItemLegs");
        expect(showModal).toHaveBeenCalledTimes(2);
        expect(locks.ItemLegs!.soleKey).toBeUndefined();
    });

    it("still ask for someone else", async () => {
        await ask(REMI, "ItemArms");
        await press(1);
        await ask(AKI, "ItemLegs");
        expect(showModal).toHaveBeenCalledTimes(2);
    });

    it("are refused for 10 minutes after a no, and the asker is told how long is left", async () => {
        await ask(AKI, "ItemArms");
        await press(0);
        expect(sendPacket.mock.lastCall![1]).toMatchObject({ answer: "refused", waitMinutes: 10 });
        vi.advanceTimersByTime(4 * 60_000);
        await ask(AKI, "ItemLegs");
        expect(showModal).toHaveBeenCalledTimes(1);
        expect(sendPacket.mock.lastCall![1]).toMatchObject({ answer: "refused", waitMinutes: 6, targetMemberNumber: AKI });
        vi.advanceTimersByTime(6 * 60_000);
        await ask(AKI, "ItemArms");
        expect(showModal).toHaveBeenCalledTimes(2);
    });

    it("can be sent again at once when the window was only closed", async () => {
        await ask(AKI, "ItemArms");
        showModal.mock.lastCall![0].onDismiss!();
        expect(sendPacket.mock.lastCall![1]).toMatchObject({ answer: "refused", waitMinutes: undefined });
        await ask(AKI, "ItemArms");
        expect(showModal).toHaveBeenCalledTimes(2);
    });
});
