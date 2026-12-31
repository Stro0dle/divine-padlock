// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HideFriendsSettings } from "@/core/hideFriends";

type Hook = (args: unknown[], next: (args: unknown[]) => unknown) => unknown;
let append: Hook;
const settings: HideFriendsSettings = {};
let level = 3;
vi.mock("@/storage", () => ({ modStorage: { padlock: settings } }));
vi.mock("@/i18n", () => ({ t: () => "Someone" }));
vi.mock("@/sdk/hooks", () => ({
    HookPriority: { TOP: 100 },
    hookOptional: (name: string, _priority: number, callback: Hook) => {
        if (name === "ChatRoomAppendChat") append = callback;
        return true;
    }
}));
const { registerFriendPresence } = await import("@/features/padlock/integration/friendPresence");
const send = (text: string, classes = "ChatMessage bce-notification") => {
    const div = document.createElement("div");
    div.className = classes;
    div.textContent = text;
    return append([div], ([node]) => (node as HTMLElement).textContent);
};

beforeEach(() => {
    vi.unstubAllGlobals();
    level = 3;
    settings.hideFriends = true;
    settings.visibleFriends = [22];
    vi.stubGlobal("Player", { GetBlindLevel: () => level });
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
