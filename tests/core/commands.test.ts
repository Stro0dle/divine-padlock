import { describe, expect, it } from "vitest";
import { blockedCommand, commandName } from "@/core/commands";

const PADLOCK = ["/untie", "/quit"];
const free = () => true;
const held = () => false;

describe("commandName", () => {
    it("reads the first word, lowercased", () => {
        expect(commandName("  /LEAVE now")).toBe("/leave");
        expect(commandName("hello")).toBeNull();
        expect(commandName("/")).toBeNull();
        expect(commandName(undefined)).toBeNull();
    });
});

describe("blockedCommand", () => {
    it("lets everything through without strict mode or padlock protection", () => {
        const ctx = { padlockProtects: false, strict: false, canLeave: held };
        expect(blockedCommand("/untie", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/leave", PADLOCK, ctx)).toBeNull();
    });

    it("keeps the padlock's own list", () => {
        const ctx = { padlockProtects: true, strict: false, canLeave: free };
        expect(blockedCommand("/untie me", PADLOCK, ctx)).toBe("/untie");
        expect(blockedCommand("/naked", PADLOCK, ctx)).toBeNull();
    });

    it("blocks cheat commands in strict mode, even without a padlock", () => {
        const ctx = { padlockProtects: false, strict: true, canLeave: free };
        expect(blockedCommand("/naked", PADLOCK, ctx)).toBe("/naked");
        expect(blockedCommand("/maxstatistics", PADLOCK, ctx)).toBe("/maxstatistics");
        expect(blockedCommand("/totalrelease", PADLOCK, ctx)).toBe("/totalrelease");
    });

    it("blocks room exits only when the player is held", () => {
        expect(blockedCommand("/leave", PADLOCK, { padlockProtects: false, strict: true, canLeave: free })).toBeNull();
        expect(blockedCommand("/leave", PADLOCK, { padlockProtects: false, strict: true, canLeave: held })).toBe("/leave");
        expect(blockedCommand("/wcegotoroom", PADLOCK, { padlockProtects: false, strict: true, canLeave: held })).toBe("/wcegotoroom");
    });

    it("never blocks ordinary or safeword commands", () => {
        const ctx = { padlockProtects: true, strict: true, canLeave: held };
        for (const command of ["/me smiles", "/whisper 1 hi", "/strict 1 on", "/connect 1", "/safewordspecific", "/beep 1 hi"]) {
            expect(blockedCommand(command, PADLOCK, ctx)).toBeNull();
        }
    });
});
