import { beforeEach, describe, expect, it, vi } from "vitest";

const mods = vi.hoisted(() => ({ names: ["Divine Padlock"] }));
const storage = vi.hoisted(() => ({ padlock: { strict: false as boolean } }));

vi.mock("@/sdk/mod", () => ({ loadedModNames: () => mods.names }));
vi.mock("@/sdk/characters", () => ({ nickname: () => "Aki" }));
vi.mock("@/storage", () => ({ modStorage: storage }));
vi.mock("@/sdk/hooks", () => ({ hook: vi.fn(), HookPriority: { OBSERVE: 0 } }));
vi.mock("@/sdk/pulse", () => ({ pulse: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/features/padlock/chatNotice", () => ({ chatNotice: vi.fn() }));

const serverSend = vi.fn();
Object.assign(globalThis, { ServerSend: serverSend, Player: { Ownership: { MemberNumber: 42 } } });

const { checkCleanse } = await import("@/features/padlock/antiCheat/cleanse");
const { chatNotice } = await import("@/features/padlock/chatNotice");

describe("BC Cleanse check", () => {
    beforeEach(() => {
        serverSend.mockClear();
        vi.mocked(chatNotice).mockClear();
    });

    it("says nothing while BC Cleanse isn't loaded", () => {
        checkCleanse();
        expect(chatNotice).not.toHaveBeenCalled();
        expect(serverSend).not.toHaveBeenCalled();
    });

    it("asks to uninstall it once, and beeps the owner only in strict mode", () => {
        mods.names = ["Divine Padlock", "BCCleanse"];
        checkCleanse();
        checkCleanse();
        expect(chatNotice).toHaveBeenCalledOnce();
        expect(chatNotice).toHaveBeenCalledWith("cleanse.uninstall");
        expect(serverSend).not.toHaveBeenCalled();

        storage.padlock.strict = true;
        checkCleanse();
        checkCleanse();
        expect(serverSend).toHaveBeenCalledOnce();
        expect(serverSend).toHaveBeenCalledWith("AccountBeep", { MemberNumber: 42, BeepType: "", Message: "cleanse.owner_beep" });
    });
});
