import { describe, expect, it } from "vitest";
import { BLOCKED_CHEAT_COMMANDS } from "@/config";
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
        const ctx = { padlockProtects: false, strict: false, wearsPadlock: true, canLeave: held };
        expect(blockedCommand("/untie", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/leave", PADLOCK, ctx)).toBeNull();
    });

    it("keeps the padlock's own list", () => {
        const ctx = { padlockProtects: true, strict: false, wearsPadlock: true, canLeave: free };
        expect(blockedCommand("/untie me", PADLOCK, ctx)).toBe("/untie");
        expect(blockedCommand("/naked", PADLOCK, ctx)).toBeNull();
    });

    it("blocks nothing while no Divine Padlock is worn, even in strict mode", () => {
        const ctx = { padlockProtects: false, strict: true, wearsPadlock: false, canLeave: held };
        for (const command of ["/unlock", "/naked", "/totalrelease", "/leave", "/untie"]) {
            expect(blockedCommand(command, PADLOCK, ctx)).toBeNull();
        }
    });

    it("blocks cheat commands in strict mode while a padlock is worn, even without its protection", () => {
        const ctx = { padlockProtects: false, strict: true, wearsPadlock: true, canLeave: free };
        expect(blockedCommand("/naked", PADLOCK, ctx)).toBe("/naked");
        expect(blockedCommand("/maxstatistics", PADLOCK, ctx)).toBe("/maxstatistics");
        expect(blockedCommand("/totalrelease", PADLOCK, ctx)).toBe("/totalrelease");
    });

    it("blocks room exits only when the player is held", () => {
        expect(blockedCommand("/leave", PADLOCK, { padlockProtects: false, strict: true, wearsPadlock: true, canLeave: free })).toBeNull();
        expect(blockedCommand("/leave", PADLOCK, { padlockProtects: false, strict: true, wearsPadlock: true, canLeave: held })).toBe("/leave");
        expect(blockedCommand("/wcegotoroom", PADLOCK, { padlockProtects: false, strict: true, wearsPadlock: true, canLeave: held })).toBe("/wcegotoroom");
    });

    it("allows cheat commands aimed at someone else", () => {
        const ctx = { padlockProtects: true, strict: true, wearsPadlock: true, canLeave: held, targetsOther: (t: string) => t === "1234" };
        expect(blockedCommand("/untie 1234", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/totalrelease 1234", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/untie", PADLOCK, ctx)).toBe("/untie");
        expect(blockedCommand("/untie 99", PADLOCK, ctx)).toBe("/untie");
        expect(blockedCommand("/maxstatistics 1234", PADLOCK, ctx)).toBe("/maxstatistics");
    });

    it("reads ULTRAbc targets past the first argument", () => {
        const ctx = { padlockProtects: false, outfitLocked: true, strict: true, wearsPadlock: true, canLeave: held, targetsOther: (t: string) => t === "1234" };
        expect(blockedCommand("/pose2 Kneel", PADLOCK, ctx)).toBe("/pose2");
        expect(blockedCommand("/pose2 Kneel 1234", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/allcolor #ff0000 1", PADLOCK, ctx)).toBe("/allcolor");
        expect(blockedCommand("/allcolor #ff0000 1 1234", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/mapx 3", PADLOCK, ctx)).toBe("/mapx");
        expect(blockedCommand("/timercell 5", PADLOCK, ctx)).toBe("/timercell");
    });

    it("lets the wearer /dlock themselves", () => {
        const ctx = { padlockProtects: true, outfitLocked: true, strict: true, wearsPadlock: true, canLeave: held, targetsOther: () => false };
        expect(blockedCommand("/dlock me", BLOCKED_CHEAT_COMMANDS, ctx)).toBeNull();
    });

    it("never blocks ordinary or safeword commands", () => {
        const ctx = { padlockProtects: true, strict: true, wearsPadlock: true, canLeave: held, targetsOther: (t: string) => t === "1" };
        for (const command of ["/me smiles", "/whisper 1 hi", "/strict 1 on", "/connect 1", "/safeword", "/safewordspecific", "/beep 1 hi"]) {
            expect(blockedCommand(command, [...PADLOCK, "/strict"], ctx)).toBeNull();
        }
    });

    it("blocks outfit commands on the wearer only while the outfit is locked", () => {
        const others = (t: string) => t === "1234";
        const locked = { padlockProtects: false, outfitLocked: true, strict: false, wearsPadlock: true, canLeave: free, targetsOther: others };
        expect(blockedCommand("/naked", PADLOCK, locked)).toBe("/naked");
        expect(blockedCommand("/wtoggle", PADLOCK, locked)).toBe("/wtoggle");
        expect(blockedCommand("/naked 1234", PADLOCK, locked)).toBeNull();
        expect(blockedCommand("/wimport2 1234", PADLOCK, locked)).toBeNull();
        expect(blockedCommand("/naked", PADLOCK, { ...locked, outfitLocked: false })).toBeNull();
    });

    it("blocks /infolock only while a protected padlock hides its settings or timer", () => {
        const ctx = { padlockProtects: true, strict: false, wearsPadlock: true, canLeave: free };
        expect(blockedCommand("/infolock", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/infolock", PADLOCK, { ...ctx, hidesInfo: true })).toBe("/infolock");
        expect(blockedCommand("/infolock", PADLOCK, { ...ctx, strict: true })).toBeNull();
        expect(blockedCommand("/infolock", PADLOCK, { ...ctx, padlockProtects: false, hidesInfo: true })).toBeNull();
    });

    it("reads the target of /solidity from its second argument", () => {
        const ctx = { padlockProtects: true, strict: true, wearsPadlock: true, canLeave: free, targetsOther: (t: string) => t === "1234" };
        expect(blockedCommand("/solidity 1 1234", PADLOCK, ctx)).toBeNull();
        expect(blockedCommand("/solidity 1", PADLOCK, ctx)).toBe("/solidity");
    });
});
