import { beforeEach, describe, expect, it, vi } from "vitest";

const shown = vi.hoisted(() => vi.fn());
const stored = vi.hoisted(() => ({ padlock: {} as Record<string, unknown> }));
vi.mock("@/i18n", () => ({ t: (key: string, values: Record<string, string> = {}) => [key, values.name, values.by].filter(Boolean).join("|") }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: shown } }));
vi.mock("@/storage", () => ({ storageOf: () => stored }));

const person = (member: number, name: string, self = false) => ({ MemberNumber: member, Name: name, IsPlayer: () => self }) as unknown as Character;
const aki = person(2, "Aki");

async function messageFor(wearer: Character, by?: { member: number; name: string }): Promise<string> {
    stored.padlock = { slotLock: { groups: ["ItemArms"], by } };
    const { explainBlock } = await import("@/features/padlock/antiCheat/explainBlock");
    explainBlock("slots", wearer);
    return shown.mock.calls[0]![0].message;
}

describe("explainBlock", () => {
    beforeEach(() => {
        vi.resetModules();
        shown.mockClear();
        vi.stubGlobal("CharacterNickname", (character: Character) => character.Name);
        vi.stubGlobal("Player", person(1, "Me", true));
        vi.stubGlobal("ChatRoomCharacter", []);
    });

    it("names who set the slots on someone else", async () => {
        expect(await messageFor(aki, { member: 3, name: "Bunny" })).toBe("blocked_by.other_by|Aki|Bunny");
    });

    it("names only the wearer when they set the slots themselves", async () => {
        expect(await messageFor(aki)).toBe("blocked_by.other|Aki");
        vi.resetModules();
        shown.mockClear();
        expect(await messageFor(aki, { member: 2, name: "Aki" })).toBe("blocked_by.other|Aki");
    });

    it("names who set the slots on the player", async () => {
        expect(await messageFor(Player, { member: 3, name: "Bunny" })).toBe("blocked_by.own_by|Bunny");
    });
});
