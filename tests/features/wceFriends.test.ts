// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

type Hook = (args: unknown[], next: (args: unknown[]) => unknown) => unknown;
const hooks = new Map<string, Hook>();
const settings: { hideFriends?: boolean; visibleFriends?: number[] } = {};
let level = 3;
vi.mock("@/storage", () => ({ modStorage: { padlock: settings } }));
vi.mock("@/i18n", () => ({ t: () => "Someone" }));
vi.mock("@/sdk/hooks", () => ({
    HookPriority: { TOP: 100 },
    hook: (name: string, _priority: number, callback: Hook) => hooks.set(name, callback)
}));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn() } }));
const { registerFriendPresence, hideMessengerFriends } = await import("@/features/padlock/integration/wceFriends");
const send = (text: string, classes = "ChatMessage bce-notification") => {
    const div = document.createElement("div");
    div.className = classes;
    div.textContent = text;
    return hooks.get("ChatRoomAppendChat")!([div], ([node]) => (node as HTMLElement).textContent);
};

beforeEach(() => {
    vi.unstubAllGlobals();
    level = 3;
    settings.hideFriends = true;
    settings.visibleFriends = [22];
    vi.stubGlobal("Player", { GetBlindLevel: () => level });
    vi.stubGlobal("FriendListBeepLog", []);
    document.body.innerHTML = '<div id="TextAreaChatLog"></div>';
    registerFriendPresence();
});

describe("WCE presence notifications in chat", () => {
    it("masks the initial list before append, preserving names with commas and exceptions", () => {
        expect(send("Now online: Alice (11), Bob, Jr (22), Casey (33)"))
            .toBe("Now online: Someone (######), Bob, Jr (22), Someone (######)");
    });
    it("covers early login notices without deleting BC metadata or duplicating masks", () => {
        const log = document.getElementById("TextAreaChatLog")!;
        log.innerHTML = '<div class="ChatMessage bce-notification"><time>12:34</time>Now online: Alice (11), Bob (22)</div>';
        const time = log.querySelector("time");
        registerFriendPresence();
        registerFriendPresence();
        expect(log.querySelector("time")).toBe(time);
        expect(log.textContent).toBe("12:34Now online: Someone (######), Bob (22)");
    });
    it("checks level and current settings on every online and offline change", () => {
        expect(send("Now offline: Alice (11)")).toBe("Now offline: Someone (######)");
        level = 2;
        expect(send("Now online: Alice (11)")).toBe("Now online: Alice (11)");
        level = 3;
        settings.visibleFriends = [11];
        expect(send("Now offline: Alice (11)")).toBe("Now offline: Alice (11)");
        settings.hideFriends = false;
        expect(send("Now online: Bob (22)")).toBe("Now online: Bob (22)");
    });
    it("recognizes both localized WCE prefixes", () => {
        expect(send("现在在线：Alice (11)")).toBe("现在在线：Someone (######)");
        expect(send("现在离线：Alice (11)")).toBe("现在离线：Someone (######)");
    });
    it("leaves ordinary messages and unrelated notifications alone", () => {
        expect(send("Now online: Alice (11)", "ChatMessage ChatMessageChat")).toBe("Now online: Alice (11)");
        expect(send("Beep from Alice (11)")).toBe("Beep from Alice (11)");
    });
    it("preserves already hidden names alongside visible exceptions", () => {
        expect(send("Now online: Someone (######), Bob (22)")).toBe("Now online: Someone (######), Bob (22)");
    });
});

describe("WCE presence popups", () => {
    it("masks them and leaves other beeps alone", () => {
        const show = (text: string) => hooks.get("ServerShowBeep")!([text, 5000, {}], (args) => args);
        expect(show("Now online: Alice (11), Bob (22)")).toEqual(["Now online: Someone (######), Bob (22)", 5000, {}]);
        expect(show("Beep from Alice (11)")).toEqual(["Beep from Alice (11)", 5000, {}]);
    });
});

describe("WCE messenger", () => {
    const entry = (id: number) => document.getElementById(`bce-friend-list-entry-${id}`)!;
    const chat = () => document.getElementById("bce-message-right-container")!;
    beforeEach(() => {
        document.body.innerHTML = [11, 22, 33].map((id) => `<div class="bce-friend-list-entry" id="bce-friend-list-entry-${id}"></div>`).join("") +
            '<div id="bce-message-right-container"></div>';
    });

    it("hides friends, except the listed ones and those who beeped", () => {
        vi.stubGlobal("FriendListBeepLog", [{ MemberNumber: 33 }, { MemberNumber: 11, Sent: true }]);
        hideMessengerFriends();
        expect([11, 22, 33].map((id) => entry(id).style.display)).toEqual(["none", "", ""]);
        expect(chat().style.display).toBe("");
    });

    it("hides the open chat of a hidden friend until sight returns", () => {
        entry(11).classList.add("bce-friend-list-selected");
        hideMessengerFriends();
        expect(chat().style.display).toBe("none");
        level = 0;
        hideMessengerFriends();
        expect([entry(11).style.display, chat().style.display]).toEqual(["", ""]);
    });
});
