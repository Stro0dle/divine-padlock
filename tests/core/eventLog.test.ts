import { describe, expect, it } from "vitest";
import { appendEvent, findPossibleRemoval, sanitizeEventLog, type PadlockEvent, type RemovalCheck } from "@/core/eventLog";
import { BaseLock, KeyHolderRole } from "@/core/roles";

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

describe("findPossibleRemoval", () => {
    const WEARER = 10;
    const ME = 20;
    const OWNER = 30;
    const OTHER = 99;
    const NOW = 10_000_000;
    const check = (extra: Partial<RemovalCheck> = {}): RemovalCheck => ({
        wearer: WEARER, me: ME, now: NOW, lovers: [], assetExists: true, placedBy: ME, config: {}, since: 0, ...extra
    });
    const find = (event: Omit<PadlockEvent, "group">, extra?: Partial<RemovalCheck>, before: PadlockEvent[] = []) =>
        findPossibleRemoval([...before, { group: "ItemArms", ...event }], "ItemArms", 0, check(extra));

    it("rejects a release the wearer wrote herself on a padlock that was valid", () => {
        expect(find({ t: 5, kind: "released_invalid", by: WEARER })).toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.LOVERS, lovers: [OTHER] })).toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.OWNER, owner: OWNER })).toBeNull();
    });

    it("accepts a release once the base lock or the item lost its reason", () => {
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.LOVERS })).not.toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.OWNER })).not.toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { assetExists: false })).not.toBeNull();
    });

    it("accepts a key only from someone who could hold one", () => {
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER })).not.toBeNull();
        expect(find({ t: 5, kind: "unlocked_key" })).toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: WEARER })).toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: WEARER }, { config: { memberNumbers: [WEARER] } })).not.toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER }, { config: { soleKey: true } })).toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: OWNER }, { owner: OWNER, config: { soleKey: true } })).not.toBeNull();
    });

    it("rejects a key the log says the keyholder used when she has no record of it", () => {
        expect(find({ t: 5_000, kind: "unlocked_key", by: ME })).toBeNull();
        expect(find({ t: 5_000, kind: "unlocked_key", by: ME }, { config: { soleKey: true } })).toBeNull();
        expect(find({ t: 5_000, kind: "unlocked_key", by: ME }, { opened: [1, 4_000] })).not.toBeNull();
        expect(find({ t: 5_000_000, kind: "unlocked_key", by: ME }, { opened: [4_000] })).toBeNull();
        // Acting on the wearer is not opening this padlock.
        expect(find({ t: 5_000, kind: "unlocked_key", by: ME }, { touched: [4_000] })).toBeNull();
        expect(find({ t: 5_000, kind: "unlocked_combination", by: ME }, { config: { combination: { type: "pin" } } })).toBeNull();
    });

    it("checks owner and lover keys against the server", () => {
        const owner = { config: { minimumRole: KeyHolderRole.OWNER } };
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER }, owner)).toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: OWNER }, { ...owner, owner: OWNER })).not.toBeNull();
        const lover = { config: { minimumRole: KeyHolderRole.LOVER } };
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER }, lover)).toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER }, { ...lover, lovers: [OTHER] })).not.toBeNull();
    });

    it("accepts a combination only if the padlock had one that opens it", () => {
        expect(find({ t: 5, kind: "unlocked_combination", by: WEARER })).toBeNull();
        expect(find({ t: 5, kind: "unlocked_combination", by: WEARER }, { config: { combination: { type: "pin" } } })).not.toBeNull();
        expect(find({ t: 5, kind: "unlocked_combination", by: WEARER }, { config: { combination: { type: "pin" }, soleKey: true } })).toBeNull();
    });

    it("accepts a timer only once it ran out, by both clocks", () => {
        const unlockTime = new Date(1_000_000).toISOString();
        expect(find({ t: 5, kind: "unlocked_timer" }, { config: { unlockTime } })).toBeNull();
        expect(find({ t: 1_000_000, kind: "unlocked_timer" }, { config: { unlockTime } })).not.toBeNull();
        expect(find({ t: 1_000_000, kind: "unlocked_timer" }, { config: { unlockTime }, now: 500_000 })).toBeNull();
        expect(find({ t: 5, kind: "unlocked_timer" })).toBeNull();
    });

    it("trusts the log's settings after a change by someone who could make it", () => {
        const changed: PadlockEvent[] = [{ t: 1, kind: "config_changed", group: "ItemArms", by: OTHER }];
        expect(find({ t: 5, kind: "unlocked_combination", by: WEARER }, {}, changed)).not.toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, {}, changed)).toBeNull();
    });

    it("ignores setting changes the wearer forged", () => {
        const forged = (by?: number, kind: PadlockEvent["kind"] = "config_changed"): PadlockEvent[] => [{ t: 1, kind, group: "ItemArms", by }];
        const timer = { t: 5, kind: "unlocked_timer" } as const;
        expect(find(timer, {}, forged(WEARER))).toBeNull();
        expect(find(timer, {}, forged(undefined))).toBeNull();
        expect(find(timer, {}, forged(ME))).toBeNull();
        expect(find(timer, {}, forged(WEARER, "remote_changed"))).toBeNull();
        expect(find(timer, { config: { soleKey: true } }, forged(OTHER))).toBeNull();
        expect(find(timer, { since: 1_000_000 }, forged(OTHER))).toBeNull();
    });
});
