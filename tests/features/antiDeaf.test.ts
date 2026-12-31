import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_RELATIONSHIP, PutRole, type Relationship } from "@/core/roles";
import type { ModStorage } from "@/core/types";

type Handler = (data: unknown, sender: { memberNumber: number; name: string; character?: unknown }) => unknown;
const handlers = new Map<string, Handler>();
const modal = { buttons: [] as { onClick: () => void }[] };
const padlock: ModStorage["padlock"] = {};
const relations = new Map<number, Relationship>();
let locked = false;

vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ findCharacter: () => null, nickname: () => "Someone" }));
vi.mock("@/sdk/messaging", () => ({
    onPacket: vi.fn(),
    onRequest: (name: string, _schema: unknown, handler: Handler) => handlers.set(name, handler),
    request: vi.fn(),
    sendPacket: vi.fn()
}));
vi.mock("@/sdk/ui/modal", () => ({ closeModal: vi.fn(), showModal: (options: typeof modal) => { modal.buttons = options.buttons; } }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/storage", () => ({ modStorage: { padlock }, saveStorage: vi.fn() }));
vi.mock("@/features/padlock/strict/ownerSettings", () => ({ playerSettingsLocked: () => locked }));
vi.mock("@/features/padlock/chatNotice", () => ({ chatNotice: vi.fn() }));
vi.mock("@/features/padlock/relations", () => ({ relationshipWithPlayer: (member: number) => relations.get(member) ?? NO_RELATIONSHIP }));

const { registerAntiSwitches } = await import("@/features/padlock/strict/antiDeaf");
const { sendPacket } = await import("@/sdk/messaging");

const OWNER = 1;
const LOVER = 2;
const FRIEND = 3;
const askFor = (request: string) => (member: number, off: boolean) => handlers.get(request)!({ off }, { memberNumber: member, name: "X", character: { MemberNumber: member } });
const ask = askFor("antiDeaf");
const askGarble = askFor("antiGarble");
const askBcx = askFor("blockBcx");
const askFriends = askFor("hideFriends");

beforeAll(() => {
    relations.set(OWNER, { ...NO_RELATIONSHIP, isOwner: true });
    relations.set(LOVER, { ...NO_RELATIONSHIP, isLover: true });
    relations.set(FRIEND, { ...NO_RELATIONSHIP, isFriend: true });
    registerAntiSwitches();
});

beforeEach(() => {
    delete padlock.antiDeafOff;
    delete padlock.antiGarbleOff;
    padlock.antiDeafRole = PutRole.LOVER;
    delete padlock.antiGarbleRole;
    delete padlock.bcxOff;
    delete padlock.bcxRole;
    delete padlock.blockedBy;
    delete padlock.hideFriends;
    delete padlock.hideFriendsRole;
    locked = false;
    modal.buttons = [];
    vi.mocked(sendPacket).mockClear();
});

describe("anti deafen requests", () => {
    it("applies the owner's change at once", () => {
        expect(ask(OWNER, true)).toEqual({ result: "ok" });
        expect(padlock.antiDeafOff).toBe(true);
    });

    it("waits for the wearer's consent below the owner", async () => {
        expect(ask(LOVER, true)).toEqual({ result: "pending" });
        expect(padlock.antiDeafOff).toBeUndefined();
        modal.buttons[1].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("antiDeafAnswer", { off: true, accepted: true }, LOVER));
        expect(padlock.antiDeafOff).toBe(true);
    });

    it("changes nothing when the wearer refuses", async () => {
        ask(LOVER, true);
        modal.buttons[0].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("antiDeafAnswer", { off: true, accepted: false }, LOVER));
        expect(padlock.antiDeafOff).toBeUndefined();
    });

    it("refuses below the role", () => {
        expect(ask(FRIEND, true)).toEqual({ result: "refused" });
    });

    it("refuses others while the owner locked the settings", () => {
        locked = true;
        expect(ask(LOVER, true)).toEqual({ result: "refused" });
        expect(ask(OWNER, true)).toEqual({ result: "ok" });
    });
});

describe("anti garble requests", () => {
    it("applies the owner's change at once, apart from anti deafen", () => {
        expect(askGarble(OWNER, true)).toEqual({ result: "ok" });
        expect(padlock.antiGarbleOff).toBe(true);
        expect(padlock.antiDeafOff).toBeUndefined();
    });

    it("refuses below the owner by default", () => {
        expect(askGarble(LOVER, true)).toEqual({ result: "refused" });
    });

    it("waits for the wearer's consent within the role", async () => {
        padlock.antiGarbleRole = PutRole.LOVER;
        expect(askGarble(LOVER, true)).toEqual({ result: "pending" });
        modal.buttons[1].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("antiGarbleAnswer", { off: true, accepted: true }, LOVER));
        expect(padlock.antiGarbleOff).toBe(true);
    });
});

describe("block BCX requests", () => {
    it("applies the owner's change at once", () => {
        expect(askBcx(OWNER, true)).toEqual({ result: "ok" });
        expect(padlock.bcxOff).toBe(true);
        expect(padlock.blockedBy).toEqual({ bcx: { member: OWNER, name: "X" } });
        expect(askBcx(OWNER, false)).toEqual({ result: "ok" });
        expect(padlock.bcxOff).toBeUndefined();
        expect(padlock.blockedBy).toBeUndefined();
    });

    it("refuses below the owner by default", () => {
        expect(askBcx(LOVER, true)).toEqual({ result: "refused" });
    });

    it("waits for the wearer's consent within the role", async () => {
        padlock.bcxRole = PutRole.LOVER;
        expect(askBcx(LOVER, true)).toEqual({ result: "pending" });
        modal.buttons[1].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("blockBcxAnswer", { off: true, accepted: true }, LOVER));
        expect(padlock.bcxOff).toBe(true);
    });
});

describe("lifting a block", () => {
    it("needs no consent within the role", () => {
        padlock.bcxRole = PutRole.LOVER;
        padlock.bcxOff = true;
        expect(askBcx(LOVER, false)).toEqual({ result: "ok" });
        expect(padlock.bcxOff).toBeUndefined();
        expect(modal.buttons).toEqual([]);
    });

    it("is still refused below the role or while the owner locked the settings", () => {
        padlock.bcxOff = true;
        expect(askBcx(LOVER, false)).toEqual({ result: "refused" });
        padlock.bcxRole = PutRole.LOVER;
        locked = true;
        expect(askBcx(LOVER, false)).toEqual({ result: "refused" });
        expect(padlock.bcxOff).toBe(true);
    });
});

describe("hide friends requests", () => {
    it("lets the owner toggle it without changing anti garble", () => {
        expect(askFriends(OWNER, true)).toEqual({ result: "ok" });
        expect(padlock.hideFriends).toBe(true);
        expect(padlock.blockedBy?.friends).toEqual({ member: OWNER, name: "X" });
        expect(padlock.antiGarbleOff).toBeUndefined();
        expect(askFriends(OWNER, false)).toEqual({ result: "ok" });
        expect(padlock.hideFriends).toBeUndefined();
        expect(padlock.blockedBy).toBeUndefined();
    });
    it("requires consent within the configured role", async () => {
        padlock.hideFriendsRole = PutRole.LOVER;
        expect(askFriends(LOVER, true)).toEqual({ result: "pending" });
        expect(padlock.hideFriends).toBeUndefined();
        modal.buttons[1].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("hideFriendsAnswer", { off: true, accepted: true }, LOVER));
        expect(padlock.hideFriends).toBe(true);
    });
    it("honors refusal and settings locks", async () => {
        padlock.hideFriendsRole = PutRole.LOVER;
        askFriends(LOVER, true);
        modal.buttons[0].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("hideFriendsAnswer", { off: true, accepted: false }, LOVER));
        expect(padlock.hideFriends).toBeUndefined();
        locked = true;
        expect(askFriends(LOVER, true)).toEqual({ result: "refused" });
        expect(askFriends(OWNER, true)).toEqual({ result: "ok" });
    });
    it("refuses unknown senders and malformed data", () => {
        expect(askFriends(FRIEND, true)).toEqual({ result: "refused" });
        expect(handlers.get("hideFriends")!({ off: "true" }, { memberNumber: OWNER, name: "X" })).toEqual({ result: "refused" });
        expect(padlock.hideFriends).toBeUndefined();
    });
    it("rechecks authorization when consent arrives", async () => {
        padlock.hideFriendsRole = PutRole.LOVER;
        askFriends(LOVER, true);
        locked = true;
        modal.buttons[1].onClick();
        await vi.waitFor(() => expect(sendPacket).toHaveBeenCalledWith("hideFriendsAnswer", { off: true, accepted: false }, LOVER));
        expect(padlock.hideFriends).toBeUndefined();
    });
});
