import { describe, expect, it } from "vitest";
import { appendEvent, findPossibleRemoval, packEventLog, sanitizeEventLog, sanitizeOwnEventLog, type PadlockEvent, type RemovalCheck } from "@/core/eventLog";
import { BaseLock, KeyHolderRole } from "@/core/roles";

describe("appendEvent", () => {
    it("appends and keeps only the most recent events", () => {
        let log: PadlockEvent[] = [];
        for (let t = 1; t <= 5; t++) log = appendEvent(log, { t, kind: "locked" }, 3);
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

describe("packEventLog", () => {
    const log: PadlockEvent[] = [
        { t: 1_766_200_000_000, kind: "unlocked_key", group: "ItemArms", by: 123456, detail: "LeatherCuffs" },
        { t: 1_766_200_060_000, kind: "bypass_blocked", detail: "a|b" },
        { t: 1_766_200_120_000, kind: "safeword_undone" }
    ];

    it("reads back what it packed, to the second", () => {
        expect(sanitizeEventLog(packEventLog(log))).toEqual(log);
        expect(sanitizeEventLog(packEventLog([{ t: 1_766_200_000_400, kind: "locked" }]))[0].t).toBe(1_766_200_000_000);
    });

    it("takes far less room than the objects, and old saves still read", () => {
        expect(JSON.stringify(packEventLog(log)).length * 2.5).toBeLessThan(JSON.stringify(log).length);
        expect(sanitizeEventLog([...log, ...packEventLog(log)])).toEqual([...log, ...log]);
    });

    it("drops packed entries it can't read", () => {
        expect(sanitizeEventLog(["", "zz|?", "abc|k|Arms"])).toEqual([{ t: parseInt("abc", 36) * 1000, kind: "unlocked_key", group: "ItemArms" }]);
    });
});

describe("appendEvent eviction", () => {
    it("evicts other events before removal events when full", () => {
        let log: PadlockEvent[] = [{ t: 1, kind: "unlocked_key", group: "ItemArms" }];
        for (let t = 2; t <= 10; t++) log = appendEvent(log, { t, kind: "locked" }, 3);
        expect(log[0]).toEqual({ t: 1, kind: "unlocked_key", group: "ItemArms" });
        expect(log.map((e) => e.t)).toEqual([1, 9, 10]);
    });

    it("drops the oldest event when everything is important", () => {
        let log: PadlockEvent[] = [];
        for (let t = 1; t <= 4; t++) log = appendEvent(log, { t, kind: "unlocked_timer", group: "ItemArms" }, 3);
        expect(log.map((e) => e.t)).toEqual([2, 3, 4]);
    });
});

describe("sanitizeOwnEventLog", () => {
    it("keeps only the logged kinds, the last 30", () => {
        const old = Array.from({ length: 40 }, (_, i) => ({ t: i + 1, kind: i % 2 ? "restored" : "unlocked_key" }));
        const log = sanitizeOwnEventLog([...old, ...packEventLog([{ t: 1_766_200_000_000, kind: "strict_enabled", by: 9 }])]);
        expect(log).toHaveLength(21);
        expect(log.every((e) => e.kind !== "restored")).toBe(true);
        expect(sanitizeOwnEventLog(Array.from({ length: 50 }, (_, i) => ({ t: i, kind: "locked" })))).toHaveLength(30);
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
        wearer: WEARER, me: ME, now: NOW, lovers: [], assetExists: true, placedBy: ME, config: {}, ...extra
    });
    const find = (event: Omit<PadlockEvent, "group">, extra?: Partial<RemovalCheck>, before: PadlockEvent[] = []) =>
        findPossibleRemoval([...before, { group: "ItemArms", ...event }], "ItemArms", 0, check(extra));

    it("rejects a release the wearer wrote herself on a padlock that was valid", () => {
        expect(find({ t: 5, kind: "released_invalid", by: WEARER })).toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.LOVERS, lovers: [OTHER] })).toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.OWNER, owner: OWNER })).toBeNull();
    });

    it("accepts a release only once the item no longer exists", () => {
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.LOVERS })).toBeNull();
        expect(find({ t: 5, kind: "released_invalid" }, { baseLock: BaseLock.OWNER })).toBeNull();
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

    it("keeps the known settings whatever setting changes the log shows", () => {
        const forged = (by?: number, kind: PadlockEvent["kind"] = "config_changed"): PadlockEvent[] => [{ t: 1, kind, group: "ItemArms", by }];
        const timer = { t: 5, kind: "unlocked_timer" } as const;
        expect(find(timer, {}, forged(WEARER))).toBeNull();
        expect(find(timer, {}, forged(undefined))).toBeNull();
        expect(find(timer, {}, forged(ME))).toBeNull();
        expect(find(timer, {}, forged(WEARER, "remote_changed"))).toBeNull();
        expect(find(timer, {}, forged(OTHER))).toBeNull();
        expect(find(timer, {}, forged(OWNER))).toBeNull();
        expect(find({ t: 5, kind: "unlocked_combination", by: WEARER }, {}, forged(OTHER))).toBeNull();
        const owner = { owner: OWNER, config: { minimumRole: KeyHolderRole.OWNER } };
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER }, owner, forged(OWNER))).toBeNull();
        expect(find({ t: 5, kind: "unlocked_key", by: OTHER }, owner, forged(OWNER, "remote_changed"))).toBeNull();
    });
});
