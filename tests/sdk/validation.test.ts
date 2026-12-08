import { beforeAll, describe, expect, it } from "vitest";
import { validatePayload } from "@/sdk/validation";
import { CombinationResultMessage, PutPadlockMessage, UpdatePadlockMessage } from "@/features/padlock/dto";

beforeAll(() => {
    const globals = globalThis as Record<string, unknown>;
    globals.IS_DEV = false;
    // Minimal BC stand-in: only item groups are valid padlock targets.
    globals.AssetGroupGet = (_family: string, name: string) =>
        name.startsWith("Item") ? { Name: name, IsItem: () => true } : name === "Hat" ? { Name: name, IsItem: () => false } : null;
});

describe("validatePayload", () => {
    it("accepts a valid packet and strips unknown properties", async () => {
        const result = await validatePayload(PutPadlockMessage, { targetMemberNumber: 5, groupName: "ItemArms", extra: "x" });
        expect(result).not.toBeNull();
        expect(result).toBeInstanceOf(PutPadlockMessage);
        expect((result as unknown as Record<string, unknown>).extra).toBeUndefined();
    });

    it("rejects non-objects", async () => {
        for (const data of [null, undefined, "x", 5, [], [{ targetMemberNumber: 1 }]]) {
            expect(await validatePayload(PutPadlockMessage, data)).toBeNull();
        }
    });

    it("rejects missing or mistyped fields", async () => {
        expect(await validatePayload(PutPadlockMessage, { groupName: "ItemArms" })).toBeNull();
        expect(await validatePayload(PutPadlockMessage, { targetMemberNumber: "5", groupName: "ItemArms" })).toBeNull();
        expect(await validatePayload(PutPadlockMessage, { targetMemberNumber: 5, groupName: "Hat" })).toBeNull();
        expect(await validatePayload(PutPadlockMessage, { targetMemberNumber: 5, groupName: "Nope" })).toBeNull();
    });

    it("validates nested configs", async () => {
        const base = { targetMemberNumber: 5, groupName: "ItemArms" };
        expect(await validatePayload(UpdatePadlockMessage, { ...base, config: { note: "hi", memberNumbers: [1, 2] } })).not.toBeNull();
        expect(await validatePayload(UpdatePadlockMessage, { ...base, config: { memberNumbers: [1.5] } })).toBeNull();
        expect(await validatePayload(UpdatePadlockMessage, { ...base, config: { note: "x".repeat(5000) } })).toBeNull();
        expect(await validatePayload(UpdatePadlockMessage, {
            ...base, config: { combinationToLock: { type: "pin", value: "<script>" } }
        })).toBeNull();
        expect(await validatePayload(UpdatePadlockMessage, { ...base, config: "not an object" })).toBeNull();
    });

    it("restricts enumerations", async () => {
        expect(await validatePayload(CombinationResultMessage, { nonce: "n", result: "ok" })).not.toBeNull();
        expect(await validatePayload(CombinationResultMessage, { nonce: "n", result: "maybe" })).toBeNull();
    });
});
