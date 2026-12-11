import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_RELATIONSHIP, PutRole, type Relationship } from "@/core/roles";

type Handler = (data: unknown, sender: { memberNumber: number; name: string; character?: unknown }) => unknown;
const handlers = new Map<string, Handler>();
const modal = { buttons: [] as { onClick: () => void }[] };
const padlock: { antiDeafOff?: boolean; antiDeafRole?: PutRole } = {};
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
vi.mock("@/features/padlock/ownerSettings", () => ({ playerSettingsLocked: () => locked }));
vi.mock("@/features/padlock/relations", () => ({ relationshipWithPlayer: (member: number) => relations.get(member) ?? NO_RELATIONSHIP }));

const { registerAntiDeaf } = await import("@/features/padlock/antiDeaf");
const { sendPacket } = await import("@/sdk/messaging");

const OWNER = 1;
const LOVER = 2;
const FRIEND = 3;
const ask = (member: number, off: boolean) => handlers.get("antiDeaf")!({ off }, { memberNumber: member, name: "X", character: { MemberNumber: member } });

beforeAll(() => {
    relations.set(OWNER, { ...NO_RELATIONSHIP, isOwner: true });
    relations.set(LOVER, { ...NO_RELATIONSHIP, isLover: true });
    relations.set(FRIEND, { ...NO_RELATIONSHIP, isFriend: true });
    registerAntiDeaf();
});

beforeEach(() => {
    delete padlock.antiDeafOff;
    padlock.antiDeafRole = PutRole.LOVER;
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
