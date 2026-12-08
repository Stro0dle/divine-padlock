import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    decodeBeep,
    decodePacket,
    encodeBeep,
    encodePacket,
    KeyedQueue,
    PACKET_TAG,
    PendingRequests,
    parseRequestEnvelope
} from "@/sdk/protocol";

const KEY = "ULTIMATE_PADLOCK";

describe("packets", () => {
    it("round-trips a packet through the hidden chat message", () => {
        const message = encodePacket(KEY, { name: "putPadlock", data: { groupName: "ItemArms" } }, 42);
        expect(message).toMatchObject({ Type: "Hidden", Content: KEY, Target: 42 });
        expect(Array.isArray(message.Dictionary)).toBe(true);
        expect(decodePacket(KEY, message)).toEqual({ name: "putPadlock", data: { groupName: "ItemArms" } });
    });

    it("omits Target for room-wide packets", () => {
        expect("Target" in encodePacket(KEY, { name: "sync" })).toBe(false);
    });

    it("ignores other mods, visible messages and malformed dictionaries", () => {
        const ours = encodePacket(KEY, { name: "x" });
        expect(decodePacket("OTHER", ours)).toBeNull();
        expect(decodePacket(KEY, { ...ours, Type: "Chat" })).toBeNull();
        expect(decodePacket(KEY, { ...ours, Dictionary: { msg: "x" } })).toBeNull();
        expect(decodePacket(KEY, { ...ours, Dictionary: [{ Tag: PACKET_TAG, Name: "" }] })).toBeNull();
        expect(decodePacket(KEY, { ...ours, Dictionary: [{ Tag: PACKET_TAG, Name: "a".repeat(65) }] })).toBeNull();
        expect(decodePacket(KEY, null)).toBeNull();
        expect(decodePacket(KEY, "string")).toBeNull();
    });

    it("finds our entry among other dictionary entries", () => {
        const message = { Type: "Hidden", Content: KEY, Dictionary: [{ Tag: "Other" }, null, { Tag: PACKET_TAG, Name: "n", Data: 1 }] };
        expect(decodePacket(KEY, message)).toEqual({ name: "n", data: 1 });
    });
});

describe("beeps", () => {
    it("round-trips requests and responses", () => {
        const request = encodeBeep(KEY, { kind: "request", envelope: { id: "id-1", name: "connect", data: { a: 1 } } });
        expect(decodeBeep(KEY, request)).toEqual({ kind: "request", envelope: { id: "id-1", name: "connect", data: { a: 1 } } });
        const response = encodeBeep(KEY, { kind: "response", envelope: { id: "id-1", data: true } });
        expect(decodeBeep(KEY, response)).toEqual({ kind: "response", envelope: { id: "id-1", data: true } });
    });

    it("never throws on foreign or broken beeps", () => {
        expect(decodeBeep(KEY, "hello")).toBeNull();
        expect(decodeBeep(KEY, "{not json")).toBeNull();
        expect(decodeBeep(KEY, JSON.stringify({ mod: "OTHER", kind: "request", id: "1", name: "x" }))).toBeNull();
        expect(decodeBeep(KEY, JSON.stringify({ mod: KEY, kind: "unknown", id: "1" }))).toBeNull();
        expect(decodeBeep(KEY, JSON.stringify({ mod: KEY, kind: "request", id: "1" }))).toBeNull();
        expect(decodeBeep(KEY, undefined)).toBeNull();
    });

    it("validates request envelopes", () => {
        expect(parseRequestEnvelope({ id: "1", name: "n" })).toEqual({ id: "1", name: "n", data: undefined });
        expect(parseRequestEnvelope({ id: 1, name: "n" })).toBeNull();
        expect(parseRequestEnvelope({ id: "x".repeat(65), name: "n" })).toBeNull();
        expect(parseRequestEnvelope([])).toBeNull();
    });
});

describe("PendingRequests", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("resolves with the response of the expected member", async () => {
        const pending = new PendingRequests();
        const result = pending.open("a", 100, 6000);
        expect(pending.settle("a", 100, { ok: 1 })).toBe(true);
        await expect(result).resolves.toEqual({ ok: true, data: { ok: 1 } });
        expect(pending.size).toBe(0);
    });

    it("ignores answers from anyone else", async () => {
        const pending = new PendingRequests();
        const result = pending.open("a", 100, 6000);
        expect(pending.settle("a", 999, "forged")).toBe(false);
        expect(pending.settle("b", 100, "unknown id")).toBe(false);
        vi.advanceTimersByTime(6000);
        await expect(result).resolves.toEqual({ ok: false, reason: "timeout" });
    });

    it("times out and forgets the request", async () => {
        const pending = new PendingRequests();
        const result = pending.open("a", 100, 1000);
        vi.advanceTimersByTime(999);
        expect(pending.size).toBe(1);
        vi.advanceTimersByTime(1);
        await expect(result).resolves.toEqual({ ok: false, reason: "timeout" });
        expect(pending.settle("a", 100, "late")).toBe(false);
    });
});

describe("KeyedQueue", () => {
    it("runs tasks of one key in order, even when the first is slower", async () => {
        const queue = new KeyedQueue<number>(() => undefined);
        const order: string[] = [];
        const slow = queue.run(1, async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
            order.push("first");
        });
        const fast = queue.run(1, () => order.push("second"));
        await Promise.all([slow, fast]);
        expect(order).toEqual(["first", "second"]);
    });

    it("does not let one key block another", async () => {
        const queue = new KeyedQueue<number>(() => undefined);
        const order: string[] = [];
        const slow = queue.run(1, async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
            order.push("slow");
        });
        await queue.run(2, () => order.push("other"));
        await slow;
        expect(order).toEqual(["other", "slow"]);
    });

    it("reports errors and keeps going", async () => {
        const errors: unknown[] = [];
        const queue = new KeyedQueue<number>((error) => errors.push(error));
        await queue.run(1, () => {
            throw new Error("boom");
        });
        let ran = false;
        await queue.run(1, () => {
            ran = true;
        });
        expect(errors).toHaveLength(1);
        expect(ran).toBe(true);
    });
});
