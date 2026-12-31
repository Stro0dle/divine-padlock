// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HideFriendsSettings } from "@/core/hideFriends";

type Hook = (args: unknown[], next: (args: unknown[]) => unknown) => unknown;
const hooks = new Map<string, Hook>();
const settings: HideFriendsSettings = {};
let level = 3;
vi.mock("@/storage", () => ({ modStorage: { padlock: settings } }));
vi.mock("@/i18n", () => ({ t: () => "Someone" }));
vi.mock("@/sdk/hooks", () => ({
    HookPriority: { TOP: 100 },
    hookOptional: (name: string, _priority: number, callback: Hook) => { hooks.set(name, callback); return true; }
}));
const { registerHideFriends, refreshHiddenFriends } = await import("@/features/padlock/integration/hideFriends");
const call = (name: string, args: unknown[] = [], next = vi.fn(() => "original")) => ({ result: hooks.get(name)!(args, next), next });
const row = (id: number, variant: "old" | "new" | "none" = "new", disabled = false) =>
    `<tr class="friend-list-row"><td class="MemberName"><span class="friend-list-search-cell">Name${id}</span></td>` +
    `<td class="MemberNumber"><span class="friend-list-search-cell">${id}</span></td><td>` +
    (variant === "none" ? "" : `<button ${disabled ? "disabled" : ""} ${variant === "old" ? 'class="fl-online-friends-content"' : `id="friend-list-action-beep-${id}" class="friend-list-actions-item"`}>Beep</button>`) +
    `</td></tr>`;
const render = (rows = row(10) + row(20)) => {
    document.body.innerHTML = `<input id="friend-list-search-input"><table><tbody id="friend-list">${rows}</tbody></table>`;
};
const names = () => [...document.querySelectorAll(".MemberName")].map((cell) => cell.textContent);

beforeAll(registerHideFriends);
beforeEach(() => {
    level = 3;
    settings.hideFriends = true;
    settings.visibleFriends = [];
    vi.stubGlobal("Player", { GetBlindLevel: () => level, FriendNames: new Map([[10, "Name10"]]), FriendList: [10, 20] });
    vi.stubGlobal("FriendListModeIndex", 0);
    vi.stubGlobal("FriendListSearchByProperties", vi.fn());
    render();
    call("FriendListUnload");
});

describe("hidden friends presentation", () => {
    it("works with the new action menu even though the old button is absent", () => {
        expect(document.querySelector("button.fl-online-friends-content")).toBeNull();
        const data = Object.freeze([{ MemberNumber: 10, MemberName: "Name10" }]);
        const { next, result } = call("FriendListLoadFriendList", [data]);
        expect(result).toBe("original");
        expect(next).toHaveBeenCalledWith([data]);
        expect(names()).toEqual(["Someone", "Someone"]);
        expect(document.querySelector(".MemberNumber")?.textContent).toBe("######");
        expect(document.querySelector<HTMLButtonElement>("button")?.disabled).toBe(true);
        expect(Player.FriendNames.get(10)).toBe("Name10");
        expect(Player.FriendList).toEqual([10, 20]);
    });

    it("also masks legacy rows and rows with no beep action", () => {
        render(row(10, "old") + row(20, "none"));
        refreshHiddenFriends();
        expect(names()).toEqual(["Someone", "Someone"]);
        expect(document.querySelector<HTMLButtonElement>("button")?.disabled).toBe(true);
    });

    it("keeps explicit exceptions visible and reachable", () => {
        settings.visibleFriends = [20];
        refreshHiddenFriends();
        expect(names()).toEqual(["Someone", "Name20"]);
        expect(document.getElementById("friend-list-action-beep-20")?.hasAttribute("disabled")).toBe(false);
    });

    it.each([0, 1, 2])("does not activate at blind level %s", (blind) => {
        level = blind;
        refreshHiddenFriends();
        expect(names()).toEqual(["Name10", "Name20"]);
    });

    it("defaults off and restores immediately when disabled", () => {
        delete settings.hideFriends;
        refreshHiddenFriends();
        expect(names()).toEqual(["Name10", "Name20"]);
        settings.hideFriends = true;
        call("FriendListDraw");
        expect(names()).toEqual(["Someone", "Someone"]);
        settings.hideFriends = false;
        call("FriendListDraw");
        expect(names()).toEqual(["Name10", "Name20"]);
    });

    it("restores original nodes and button state when sight returns", () => {
        render(row(10) + row(20, "new", true));
        const original = document.querySelector(".MemberName span");
        call("FriendListDraw");
        level = 0;
        call("FriendListDraw");
        expect(document.querySelector(".MemberName span")).toBe(original);
        expect(names()).toEqual(["Name10", "Name20"]);
        expect((document.getElementById("friend-list-action-beep-10") as HTMLButtonElement).disabled).toBe(false);
        expect((document.getElementById("friend-list-action-beep-20") as HTMLButtonElement).disabled).toBe(true);
    });

    it("applies exception changes while the list is already open", () => {
        call("FriendListDraw");
        settings.visibleFriends = [10];
        call("FriendListDraw");
        expect(names()).toEqual(["Name10", "Someone"]);
    });

    it("handles auto-refresh, new rows and re-entering the screen", () => {
        call("FriendListLoadFriendList");
        render(row(30));
        call("FriendListLoadFriendList");
        expect(names()).toEqual(["Someone"]);
        call("FriendListUnload");
        expect(names()).toEqual(["Name30"]);
        call("FriendListLoadFriendList");
        expect(names()).toEqual(["Someone"]);
    });

    it("masks before filtering and sorting so search cannot match a hidden name", () => {
        const search = vi.fn(() => {
            expect(document.querySelector("#friend-list")?.textContent).not.toContain("Name10");
            expect(document.querySelectorAll(".friend-list-search-cell")).toHaveLength(4);
            return "original";
        });
        call("FriendListSearchByProperties", ["Name10"], search);
        call("FriendListSort", [], search);
    });

    it("keeps the Beeps tab usable but masks the AllFriends tab", () => {
        vi.stubGlobal("FriendListModeIndex", 1);
        refreshHiddenFriends();
        expect(names()).toEqual(["Name10", "Name20"]);
        vi.stubGlobal("FriendListModeIndex", 2);
        refreshHiddenFriends();
        expect(names()).toEqual(["Someone", "Someone"]);
    });

    it("does not undo a later name change by another mod", () => {
        refreshHiddenFriends();
        document.querySelector(".MemberName")!.textContent = "Other restriction";
        level = 0;
        refreshHiddenFriends();
        expect(names()[0]).toBe("Other restriction");
    });
});

describe("friend-list beep entry point", () => {
    it("blocks hidden friends, even if an action button was already open", () => {
        expect(call("FriendListBeep", [10]).next).not.toHaveBeenCalled();
    });
    it("permits exceptions and does nothing without full blindness", () => {
        settings.visibleFriends = [10];
        expect(call("FriendListBeep", [10]).next).toHaveBeenCalled();
        level = 2;
        expect(call("FriendListBeep", [20]).next).toHaveBeenCalled();
    });
    it("keeps received beep replies and the new conversation path working", () => {
        expect(call("FriendListBeep", [10, { MemberNumber: 10 }]).next).toHaveBeenCalled();
        expect(call("FriendListBeep", [-1, null, "member:10"]).next).toHaveBeenCalled();
        vi.stubGlobal("FriendListModeIndex", 1);
        expect(call("FriendListBeep", [10]).next).toHaveBeenCalled();
    });
});
