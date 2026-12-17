import { describe, expect, it } from "vitest";
import { fromServer, trackServerEvents } from "@/sdk/serverEvents";

describe("fromServer", () => {
    it("trusts everything while the socket cannot be watched", () => {
        expect(fromServer({})).toBe(true);
    });

    it("only trusts objects the socket received", () => {
        let listener: ((...args: unknown[]) => void) | undefined;
        Object.assign(globalThis, { ServerSocket: { prependAny: (fn: (...args: unknown[]) => void) => (listener = fn) } });
        trackServerEvents();
        const received = { Source: 5 };
        listener!("ChatRoomSyncItem", received);
        expect(fromServer(received)).toBe(true);
        expect(fromServer({ Source: 5 })).toBe(false);
        expect(fromServer(null)).toBe(false);
    });
});
