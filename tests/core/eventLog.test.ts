import { describe, expect, it } from "vitest";
import { appendEvent, findRemovalEvent, sanitizeEventLog, type PadlockEvent } from "@/core/eventLog";

describe("appendEvent", () => {
    it("appends and keeps only the most recent events", () => {
        let log: PadlockEvent[] = [];
        for (let t = 1; t <= 5; t++) log = appendEvent(log, { t, kind: "restored" }, 3);
        expect(log.map((e) => e.t)).toEqual([3, 4, 5]);
    });

    it("truncates long details", () => {
        const [event] = appendEvent(undefined, { t: 1, kind: "bypass_blocked", detail: "x".repeat(500) });
        expect(event.detail).toHaveLength(80);
    });
});

describe("sanitizeEventLog", () => {
    it("drops unknown kinds, bad groups and bad member numbers", () => {
        const log = sanitizeEventLog([
            { t: 1, kind: "locked", group: "ItemArms", by: 12 },
            { t: 2, kind: "hacked" },
            { t: "3", kind: "locked" },
            { t: 4, kind: "unlocked_key", group: "<img>", by: -1 },
            null
        ]);
        expect(log).toEqual([
            { t: 1, kind: "locked", group: "ItemArms", by: 12 },
            { t: 4, kind: "unlocked_key" }
        ]);
        expect(sanitizeEventLog("nope")).toEqual([]);
    });
});

describe("findRemovalEvent", () => {
    const log: PadlockEvent[] = [
        { t: 100, kind: "unlocked_timer", group: "ItemArms" },
        { t: 200, kind: "locked", group: "ItemArms" },
        { t: 300, kind: "config_changed", group: "ItemLegs" },
        { t: 400, kind: "unlocked_combination", group: "ItemLegs", by: 5 }
    ];

    it("finds a legitimate removal of the group after the given time", () => {
        expect(findRemovalEvent(log, "ItemLegs", 250)?.kind).toBe("unlocked_combination");
    });

    it("ignores removals older than the time the padlock was last seen", () => {
        expect(findRemovalEvent(log, "ItemArms", 150)).toBeNull();
    });

    it("does not treat non-removal events as an explanation", () => {
        expect(findRemovalEvent([{ t: 10, kind: "restored", group: "ItemArms" }], "ItemArms", 0)).toBeNull();
    });
});

describe("appendEvent eviction", () => {
    it("evicts routine events before removal events when full", () => {
        let log: PadlockEvent[] = [{ t: 1, kind: "unlocked_key", group: "ItemArms" }];
        for (let t = 2; t <= 10; t++) log = appendEvent(log, { t, kind: "restored" }, 3);
        expect(log[0]).toEqual({ t: 1, kind: "unlocked_key", group: "ItemArms" });
        expect(log.map((e) => e.t)).toEqual([1, 9, 10]);
    });

    it("drops the oldest event when everything is important", () => {
        let log: PadlockEvent[] = [];
        for (let t = 1; t <= 4; t++) log = appendEvent(log, { t, kind: "unlocked_timer", group: "ItemArms" }, 3);
        expect(log.map((e) => e.t)).toEqual([2, 3, 4]);
    });
});

describe("remote wardrobe events", () => {
    it("keeps them with who did it", () => {
        const log = sanitizeEventLog([
            { t: 1, kind: "remote_connected", by: 5 },
            { t: 2, kind: "remote_changed", by: 5 },
            { t: 3, kind: "remote_undone" }
        ]);
        expect(log.map((e: PadlockEvent) => e.kind)).toEqual(["remote_changed", "remote_undone"]);
        expect(log[0].by).toBe(5);
    });
});
