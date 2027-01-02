import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/i18n", () => ({ t: (key: string) => key }));
const { memberLabel } = await import("@/ui/components/labels");

const person = (member: number, name: string, more = {}) => ({ MemberNumber: member, Name: name, ...more }) as unknown as Character;

describe("memberLabel", () => {
    beforeEach(() => {
        vi.stubGlobal("CharacterNickname", (character: Character) => character.Name);
        vi.stubGlobal("Player", person(1, "Me", { Lovership: [{ Name: "Lover", MemberNumber: 4 }], FriendNames: new Map([[5, "Friend"]]) }));
        vi.stubGlobal("ChatRoomCharacter", [person(2, "Here")]);
    });

    it("names people in the room, kept names, partners and friends", () => {
        expect(memberLabel(1)).toBe("Me (1)");
        expect(memberLabel(2, "Old name")).toBe("Here (2)");
        expect(memberLabel(3, "Kept")).toBe("Kept (3)");
        expect(memberLabel(4)).toBe("Lover (4)");
        expect(memberLabel(5)).toBe("Friend (5)");
    });

    it("looks at the wearer, then falls back to the number", () => {
        const wearer = person(7, "Wearer", { Ownership: { Name: "Owner", MemberNumber: 6 } });
        expect(memberLabel(6, undefined, wearer)).toBe("Owner (6)");
        expect(memberLabel(7, undefined, wearer)).toBe("Wearer (7)");
        expect(memberLabel(8)).toBe("#8");
        expect(memberLabel(undefined)).toBe("—");
    });
});
