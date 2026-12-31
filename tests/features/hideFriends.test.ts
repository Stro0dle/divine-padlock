// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Hook = (args: unknown[], next: (args: unknown[]) => unknown) => unknown;
const hooks = new Map<string, Hook>();
const settings: { hideFriends?: boolean; visibleFriends?: number[] } = {};
let level = 3;
vi.mock("@/storage", () => ({ modStorage: { padlock: settings } }));
vi.mock("@/i18n", () => ({ t: () => "Someone" }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn() } }));
vi.mock("@/sdk/hooks", () => ({
    HookPriority: { TOP: 100 },
    hook: (name: string, _priority: number, callback: Hook) => hooks.set(name, callback)
}));
const { registerHideFriends } = await import("@/features/padlock/integration/hideFriends");

const passes = (name: string, ...args: unknown[]) => {
    const next = vi.fn();
    hooks.get(name)!(args, next);
    return next.mock.calls.length === 1;
};
const row = (id: number) => `<tr class="friend-list-row"><td class="MemberName"><span class="friend-list-search-cell">Name${id}</span></td>` +
    `<td class="MemberNumber"><span class="friend-list-search-cell">${id}</span></td><td class="ChatRoomName">Room${id}</td>` +
    `<td class="RelationType">Owner</td><td><button id="friend-list-action-delete-${id}">Delete</button></td></tr>`;
const rows = () => [...document.querySelectorAll(".friend-list-row")];
const texts = () => rows().map((r) => [...r.children].map((cell) => cell.textContent).join(" "));
const HIDDEN = "Someone ###### - - -";
const shown = (id: number) => `Name${id} ${id} Room${id} Owner Delete`;

beforeAll(registerHideFriends);
beforeEach(() => {
    level = 3;
    settings.hideFriends = true;
    settings.visibleFriends = [];
    vi.stubGlobal("Player", { GetBlindLevel: () => level });
    vi.stubGlobal("FriendListModeIndex", 0);
    vi.stubGlobal("FriendListBeepLog", []);
    vi.stubGlobal("FriendListSearchByProperties", (text: string) => passes("FriendListSearchByProperties", text));
    document.body.innerHTML = `<input id="friend-list-search-input"><table><tbody id="friend-list">${row(10)}${row(20)}</tbody></table>`;
});

describe("hidden friends in the friend list", () => {
    it.each(["FriendListSort", "FriendListSearchByProperties"])("masks the whole row before %s", (fn) => {
        settings.visibleFriends = [20];
        hooks.get(fn)!([""], () => expect(texts()).toEqual([HIDDEN, shown(20)]));
        expect(rows().map((r) => r.hasAttribute("inert"))).toEqual([true, false]);
    });

    it.each([0, 1, 2])("shows everyone at blind level %s", (blind) => {
        level = blind;
        passes("FriendListSort");
        expect(texts()).toEqual([shown(10), shown(20)]);
    });

    it("follows blindness, the option and the listed friends while the list is open", () => {
        const button = document.querySelector("button");
        passes("FriendListDraw");
        expect(texts()).toEqual([HIDDEN, HIDDEN]);
        settings.visibleFriends = [10];
        passes("FriendListDraw");
        expect(texts()).toEqual([shown(10), HIDDEN]);
        level = 0;
        passes("FriendListDraw");
        expect(texts()).toEqual([shown(10), shown(20)]);
        expect(rows().some((r) => r.hasAttribute("inert"))).toBe(false);
        expect(document.querySelector("button")).toBe(button);
    });

    it("keeps the Beeps tab readable", () => {
        vi.stubGlobal("FriendListModeIndex", 1);
        passes("FriendListSort");
        expect(texts()).toEqual([shown(10), shown(20)]);
    });

    it("keeps a later change by another mod", () => {
        passes("FriendListSort");
        document.querySelector(".MemberName")!.textContent = "Other mod";
        level = 0;
        passes("FriendListSort");
        expect(document.querySelector(".MemberName")!.textContent).toBe("Other mod");
    });
});

describe("beeping while blind", () => {
    it("is refused for a hidden friend, from the list or by command", () => {
        expect(passes("FriendListBeep", 10)).toBe(false);
        expect(passes("CommandExecute", "/beep 10 hello")).toBe(false);
        expect(passes("CommandExecute", "/help")).toBe(true);
    });

    it("works for a listed friend, someone who beeped, and an open conversation", () => {
        settings.visibleFriends = [10];
        vi.stubGlobal("FriendListBeepLog", [{ MemberNumber: 20 }]);
        expect(passes("FriendListBeep", 10)).toBe(true);
        expect(passes("CommandExecute", "/beep 20 hello")).toBe(true);
        expect(passes("FriendListBeep", -1, null, "member:30")).toBe(true);
    });

    it("works for everyone with some sight left", () => {
        level = 2;
        expect(passes("CommandExecute", "/beep 10 hello")).toBe(true);
    });
});
