import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_KEY } from "@/config";

type Hook = (args: unknown[], next: (args: unknown[]) => unknown) => unknown;
const mocks = vi.hoisted(() => ({ hooks: new Map<string, unknown>(), packets: new Map<string, unknown>(), send: vi.fn(), sync: vi.fn() }));

vi.mock("@/sdk/messaging", () => ({ onPacket: (name: string, _: unknown, handler: unknown) => mocks.packets.set(name, handler), sendPacket: mocks.send }));
vi.mock("@/sdk/hooks", () => ({
    HookPriority: { OBSERVE: 0 },
    hook: (name: string, _: number, callback: unknown) => mocks.hooks.set(name, callback),
    debounce: (action: () => void) => ({ schedule: (delay?: number) => delay === 0 && action(), cancel: vi.fn(), flush: vi.fn() })
}));

const call = (name: string, ...args: unknown[]) => (mocks.hooks.get(name) as Hook)(args, () => undefined);
const storage = await import("@/storage");
const { resendAfterReconnect } = await import("@/storage/reconnect");
let now = 0;

async function change(note: string): Promise<void> {
    storage.modStorage.misc.language = note;
    storage.saveStorage();
    await Promise.resolve();
}

beforeAll(() => {
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("Player", { MemberNumber: 42, ExtensionSettings: {}, OnlineSettings: {}, OnlineSharedSettings: {}, IsOwnedByMemberNumber: () => false });
    vi.stubGlobal("LZString", {
        compressToBase64: (text: string) => Buffer.from(text).toString("base64"),
        decompressFromBase64: (text: string) => Buffer.from(text, "base64").toString()
    });
    vi.stubGlobal("ServerPlayerExtensionSettingsSync", mocks.sync);
    vi.stubGlobal("ServerAccountUpdate", { QueueData: vi.fn() });
    vi.stubGlobal("ServerPlayerIsInChatRoom", () => true);
    storage.loadStorage();
    resendAfterReconnect();
});

beforeEach(() => {
    now += 10 * 60_000;
    vi.stubGlobal("ServerIsConnected", true);
    mocks.sync.mockClear();
    mocks.send.mockClear();
});

describe("reconnecting", () => {
    it("sends again a save made while offline, once logged in", async () => {
        call("ServerDisconnect");
        vi.stubGlobal("ServerIsConnected", false);
        await change("fr");
        mocks.sync.mockClear();
        call("LoginResponse", "InvalidNamePassword");
        expect(mocks.sync).not.toHaveBeenCalled();
        call("LoginResponse", {});
        expect(mocks.sync).toHaveBeenCalledExactlyOnceWith(SAVE_KEY);
        call("LoginResponse", {});
        expect(mocks.sync).toHaveBeenCalledOnce();
    });

    it("sends again a save made just before the cut, not an older one", async () => {
        await change("de");
        now += 30_000;
        call("ServerDisconnect");
        mocks.sync.mockClear();
        call("LoginResponse", {});
        expect(mocks.sync).toHaveBeenCalledOnce();
        now += 10 * 60_000;
        call("ServerDisconnect");
        call("LoginResponse", {});
        expect(mocks.sync).toHaveBeenCalledOnce();
    });

    it("leaves the save alone after a login elsewhere", async () => {
        await change("es");
        call("ServerDisconnect", "ErrorDuplicatedLogin");
        mocks.sync.mockClear();
        call("LoginResponse", {});
        expect(mocks.sync).not.toHaveBeenCalled();
    });
});

describe("meeting someone", () => {
    const receive = (packet: object, known = {}) => (mocks.packets.get("syncStorage") as (data: unknown, sender: unknown) => void)(packet, { MemberNumber: 7, IsPlayer: () => false, ...known });

    it("says hello on entering a room, once it is loaded", async () => {
        call("ChatRoomSync");
        expect(mocks.send).not.toHaveBeenCalled();
        await Promise.resolve();
        expect(mocks.send).toHaveBeenCalledExactlyOnceWith("syncStorage", expect.objectContaining({ hello: true }));
    });

    it("answers a hello from someone already known, not their later changes", () => {
        const sent = { padlock: { enabled: true } };
        receive({ storage: sent }, { UltimatePadlock: sent });
        expect(mocks.send).not.toHaveBeenCalled();
        receive({ storage: sent, hello: true }, { UltimatePadlock: sent });
        expect(mocks.send).toHaveBeenCalledExactlyOnceWith("syncStorage", expect.objectContaining({ answer: true }), 7);
    });

    it("answers a broadcast, never an answer", () => {
        const sent = { padlock: { enabled: true } };
        receive({ storage: sent });
        expect(mocks.send).toHaveBeenCalledExactlyOnceWith("syncStorage", expect.objectContaining({ answer: true }), 7);
        mocks.send.mockClear();
        receive({ storage: sent, answer: true });
        expect(mocks.send).not.toHaveBeenCalled();
    });
});
