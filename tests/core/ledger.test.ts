import { describe, expect, it } from "vitest";
import { dropLost, keepPlacedBy, LEDGER_EXPIRY_MS, markLost, observeWearer, openWearer, pruneLedger, sanitizeLedger, SEEN_REFRESH_MS, tighterConfig, touchWearer, type LedgerState } from "@/core/ledger";
import { sentOpens } from "@/core/sent";
import { BaseLock, KeyHolderRole } from "@/core/roles";
import { CLOCK_MARGIN, findPossibleRemoval, type PadlockEvent } from "@/core/eventLog";

const arms = "ItemArms" as AssetGroupItemName;
const legs = "ItemLegs" as AssetGroupItemName;

describe("observeWearer", () => {
    it("starts tracking padlocks we hold the key to", () => {
        const { state, missing } = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000);
        expect(missing).toEqual([]);
        expect(state["42"]).toEqual({ name: "Alice", seenAt: 1000, padlocks: { ItemArms: { item: "Cuffs", baseLock: undefined, seenAt: 1000 } } });
    });

    it("reports tracked padlocks that are no longer worn", () => {
        const first = observeWearer({}, 42, "Alice", [arms, legs], [
            { group: arms, item: "Cuffs" },
            { group: legs, item: "Rope", baseLock: BaseLock.OWNER }
        ], 1000).state;
        const { state, missing } = observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 2000);
        expect(missing).toEqual([{ group: legs, padlock: { item: "Rope", baseLock: BaseLock.OWNER, seenAt: 1000 } }]);
        expect(Object.keys(state["42"].padlocks)).toEqual(["ItemArms"]);
    });

    it("reports a padlock whose key we lost, so whoever put it on can check why", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state;
        const { state, missing } = observeWearer(first, 42, "Alice", [arms], [], 2000);
        expect(missing).toHaveLength(1);
        expect(state["42"]).toBeUndefined();
    });

    it("reports a padlock re-placed by someone else or moved to another item", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", placedBy: 7 }], 1000).state;
        expect(observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", placedBy: 8 }], 2000).missing).toHaveLength(1);
        expect(observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Rope", placedBy: 7 }], 2000).missing).toHaveLength(1);
        expect(observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", placedBy: 7 }], 2000).missing).toEqual([]);
    });

    it("takes the settings of a padlock others may change as they come", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: {} }], 1000).state;
        const unlockTime = new Date(5000).toISOString();
        const { state } = observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: { unlockTime } }], 2000);
        expect(state["42"].padlocks.ItemArms?.config?.unlockTime).toBe(unlockTime);
    });

    it("keeps the player's own padlock as strict as first seen, whatever the wearer's save says", () => {
        const set = { memberNumbers: [5], unlockTime: new Date(5000).toISOString(), minimumRole: KeyHolderRole.OWNER };
        const mine = { group: arms, item: "Cuffs", placedBy: 7 };
        const first = observeWearer({}, 42, "Alice", [arms], [{ ...mine, config: set }], 1000, { me: 7 }).state;
        const loose = { memberNumbers: [5, 42], unlockTime: new Date(100).toISOString(), minimumRole: KeyHolderRole.PUBLIC };
        const seen = (state: typeof first, options = { me: 7 }) =>
            observeWearer(state, 42, "Alice", [arms], [{ ...mine, config: loose }], 2000, options).state["42"].padlocks.ItemArms?.config;
        expect(seen(first)).toEqual(set);
        expect(seen(touchWearer(first, 42, 1500, true))).toEqual(loose);
        expect(seen(first, { me: 8 })).toEqual(loose);
    });

    it("keeps a lost padlock until it is back on", () => {
        const lost = [{ group: arms, padlock: { item: "Cuffs", seenAt: 1000, placedBy: 7 } }];
        const state = markLost({}, 42, "Alice", lost, 1000);
        expect(state["42"]).toMatchObject({ name: "Alice", padlocks: {}, lost: { ItemArms: lost[0].padlock } });
        expect(sanitizeLedger(state)).toEqual(state);
        const still = observeWearer(state, 42, "Alice", [], [], 2000).state;
        expect(still["42"].lost?.ItemArms).toEqual(lost[0].padlock);
        const other = observeWearer(state, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", placedBy: 8 }], 2000).state;
        expect(other["42"].lost?.ItemArms).toBeDefined();
        const back = observeWearer(state, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", placedBy: 7 }], 2000).state;
        expect(back["42"].lost).toBeUndefined();
        expect(back["42"].padlocks.ItemArms?.placedBy).toBe(7);
    });

    it("keeps the base lock first seen on the player's own padlock", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", baseLock: BaseLock.EXCLUSIVE, placedBy: 7 }], 1000, { me: 7 }).state;
        const { state } = observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", baseLock: BaseLock.LOVERS, placedBy: 7 }], 2000, { me: 7 });
        expect(state["42"].padlocks.ItemArms?.baseLock).toBe(BaseLock.EXCLUSIVE);
    });

    it("keeps receipts and a strict watch, even with no padlock left", () => {
        const first = touchWearer(observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state, 42, 1500);
        const { state, touched } = observeWearer(first, 42, "Alice", [], [], 2000, { strict: { forever: true } });
        expect(touched).toEqual([1500]);
        expect(state["42"]).toMatchObject({ padlocks: {}, touched: [1500], strict: { forever: true } });
        expect(sanitizeLedger(state)).toEqual(state);
    });

    it("keeps each time a padlock was opened until it is worn again for a while", () => {
        const first = observeWearer({}, 42, "Alice", [arms, legs], [{ group: arms, item: "Cuffs" }, { group: legs, item: "Irons" }], 1000).state;
        const opened = openWearer(openWearer(first, 42, [arms], 1500), 42, [arms, legs], 100_000);
        expect(opened["42"].opened).toEqual({ ItemArms: [1500, 100_000], ItemLegs: [100_000] });
        expect(openWearer(opened, 42, [arms], 101_000)).toBe(opened);
        expect(sanitizeLedger(opened)).toEqual(opened);

        const gone = observeWearer(opened, 42, "Alice", [legs], [{ group: legs, item: "Irons" }], 110_000);
        expect(gone.opened).toEqual({ ItemArms: [1500, 100_000], ItemLegs: [100_000] });
        expect(gone.state["42"].opened).toEqual({ ItemArms: [1500, 100_000], ItemLegs: [100_000] });
        const later = observeWearer(gone.state, 42, "Alice", [legs], [{ group: legs, item: "Irons" }], 100_000 + 6 * 60_000);
        expect(later.state["42"].opened).toEqual({ ItemArms: [1500, 100_000] });
    });

    it("accepts a second unlock after a relock the wearer was never seen with", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state;
        const opened = openWearer(openWearer(first, 42, [arms], 100_000), 42, [arms], 400_000);
        const { missing, opened: receipts } = observeWearer(opened, 42, "Alice", [], [], 500_000);
        const check = { wearer: 42, me: 7, now: 500_000, lovers: [], assetExists: true, placedBy: 7, opened: receipts[arms] };
        const log: PadlockEvent[] = [{ t: 100_500, kind: "unlocked_key", group: arms, by: 7 }, { t: 400_500, kind: "unlocked_key", group: arms, by: 7 }];
        expect(findPossibleRemoval(log, arms, missing[0].padlock.seenAt - CLOCK_MARGIN, check)).not.toBeNull();
        expect(findPossibleRemoval([{ t: 800_000, kind: "unlocked_key", group: arms, by: 7 }], arms, 0, check)).toBeNull();
    });

    it("reports everything when the wearer shows up with no padlock at all", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state;
        expect(observeWearer(first, 42, "Alice", [], [], 2000).missing).toHaveLength(1);
    });

    it("keeps only the most recently seen wearers", () => {
        let state: LedgerState = {};
        for (let n = 1; n <= 4; n++) state = observeWearer(state, n, `W${n}`, [arms], [{ group: arms, item: "Cuffs" }], n, { max: 2 }).state;
        expect(Object.keys(state).sort()).toEqual(["3", "4"]);
    });
});

describe("dropLost", () => {
    it("removes lost padlocks and empty wearers, keeps the rest", () => {
        const padlock = { item: "Cuffs", seenAt: 1 };
        const state = markLost({}, 7, "Bob", [{ group: arms, padlock }, { group: "ItemLegs", padlock }], 1);
        const one = dropLost(state, 7, [arms]);
        expect(one["7"].lost).toEqual({ ItemLegs: padlock });
        expect(dropLost(one, 7, ["ItemLegs"])).toEqual({});
        expect(dropLost(one, 7, [arms])).toBe(one);
        expect(dropLost(state, 8, [arms])).toBe(state);
        const worn = markLost(observeWearer({}, 7, "Bob", [arms], [{ group: arms, item: "Cuffs" }], 1).state, 7, "Bob", [{ group: "ItemLegs", padlock }], 1);
        expect(dropLost(worn, 7, ["ItemLegs"])["7"]).toMatchObject({ padlocks: { ItemArms: { item: "Cuffs" } } });
        expect(dropLost(worn, 7, ["ItemLegs"])["7"].lost).toBeUndefined();
    });
});

describe("sanitizeLedger", () => {
    it("keeps valid entries only", () => {
        const ledger = sanitizeLedger({
            "42": { name: "Alice", seenAt: 5, padlocks: { ItemArms: { item: "Cuffs", seenAt: 5, baseLock: "Nope" }, Bad: { item: "x", seenAt: 1 } } },
            "x": { seenAt: 1, padlocks: {} },
            "43": { seenAt: 1, padlocks: {} }
        });
        expect(ledger).toEqual({ "42": { name: "Alice", seenAt: 5, padlocks: { ItemArms: { item: "Cuffs", seenAt: 5, baseLock: undefined } } } });
    });
});

describe("ledger item look and settings", () => {
    it("keeps the item's look and public settings so the item can be put back", () => {
        const { state } = observeWearer({}, 42, "Alice", ["ItemArms" as AssetGroupItemName], [{
            group: "ItemArms" as AssetGroupItemName,
            item: "StrappedPetsuitArms",
            look: { color: ["#000", "Default"], craft: { Name: "Remi's Strap" }, property: { TypeRecord: { s: 1 } } },
            config: { minimumRole: "owner" as never, note: "hi", combination: { type: "password", hash: "h", salt: "s" } as never }
        }], 5);
        const padlock = sanitizeLedger(JSON.parse(JSON.stringify(state)))["42"].padlocks.ItemArms!;
        expect(padlock.look).toEqual({ color: ["#000", "Default"], craft: { Name: "Remi's Strap" }, property: { TypeRecord: { s: 1 } } });
        expect(padlock.config).toMatchObject({ minimumRole: "owner", note: "hi" });
        expect(JSON.stringify(padlock.config)).not.toContain("\"h\"");
    });

    it("remembers who put the padlock on, and drops a bad value", () => {
        const { state } = observeWearer({}, 42, "Alice", [arms, legs],
            [{ group: arms, item: "Cuffs", placedBy: 7 }, { group: legs, item: "Cuffs", placedBy: -1 }], 1000);
        expect(state["42"].padlocks.ItemArms?.placedBy).toBe(7);
        expect(state["42"].padlocks.ItemLegs?.placedBy).toBeUndefined();
        const back = sanitizeLedger(JSON.parse(JSON.stringify(state)));
        expect(back["42"].padlocks.ItemArms?.placedBy).toBe(7);
        expect(sanitizeLedger({ 42: { name: "A", seenAt: 1, padlocks: { ItemArms: { item: "C", seenAt: 1, placedBy: "7" } } } })["42"].padlocks.ItemArms?.placedBy).toBeUndefined();
    });

    it("drops a look that is too big or malformed", () => {
        const { state } = observeWearer({}, 42, "Alice", [], [{
            group: "ItemArms" as AssetGroupItemName, item: "Cuffs", look: { property: { Text: "x".repeat(10_000) } }
        }], 5);
        expect(state["42"].padlocks.ItemArms!.look).toBeUndefined();
        expect(sanitizeLedger({ "42": { name: "A", seenAt: 1, padlocks: { ItemArms: { item: "Cuffs", seenAt: 1, look: "nope" } } } })["42"].padlocks.ItemArms!.look).toBeUndefined();
    });
});

describe("ledger storage savings", () => {
    const cuffs = [{ group: arms, item: "Cuffs" }];

    it("keeps seenAt while it is recent, so repeated snapshots do not change the save", () => {
        const first = observeWearer({}, 42, "Alice", [arms], cuffs, 1000).state;
        const again = observeWearer(first, 42, "Alice", [arms], cuffs, 1000 + SEEN_REFRESH_MS - 1).state;
        expect(JSON.stringify(again)).toBe(JSON.stringify(first));
        const later = observeWearer(again, 42, "Alice", [arms], cuffs, 1000 + SEEN_REFRESH_MS).state;
        expect(later["42"].seenAt).toBe(1000 + SEEN_REFRESH_MS);
        expect(later["42"].padlocks.ItemArms!.seenAt).toBe(1000 + SEEN_REFRESH_MS);
    });

    it("keeps only the padlocks the player placed", () => {
        const state: LedgerState = {
            "1": { name: "Mine", seenAt: 1, padlocks: { ItemArms: { item: "Cuffs", seenAt: 1, placedBy: 7 }, ItemLegs: { item: "Rope", seenAt: 1, placedBy: 8 } } },
            "2": { name: "Other", seenAt: 1, padlocks: { ItemArms: { item: "Cuffs", seenAt: 1, placedBy: 8 } } },
            "3": { name: "Watched", seenAt: 1, padlocks: {}, strict: { forever: true } }
        };
        const kept = keepPlacedBy(state, 7);
        expect(Object.keys(kept)).toEqual(["1", "3"]);
        expect(Object.keys(kept["1"].padlocks)).toEqual(["ItemArms"]);
    });

    it("forgets wearers not seen for 90 days", () => {
        const state: LedgerState = {
            "1": { name: "Old", seenAt: 0, padlocks: { ItemArms: { item: "Cuffs", seenAt: 0 } } },
            "2": { name: "New", seenAt: LEDGER_EXPIRY_MS, padlocks: { ItemArms: { item: "Cuffs", seenAt: LEDGER_EXPIRY_MS } } }
        };
        expect(Object.keys(pruneLedger(state, 50, LEDGER_EXPIRY_MS + 1))).toEqual(["2"]);
        expect(pruneLedger(state, 50)).toBe(state);
    });
});

describe("ledger and log together", () => {
    it("accepts a timer the placer never saw, sole-key padlock or not", () => {
        for (const config of [{}, { soleKey: true }]) {
            const { state } = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config, placedBy: 7 }], 1000);
            const padlock = state["42"].padlocks.ItemArms!;
            const timerEnd: PadlockEvent[] = [{ t: 5000, kind: "unlocked_timer", group: "ItemArms" }];
            const check = { me: 7, assetExists: true, placedBy: 7, config: padlock.config };
            expect(findPossibleRemoval(timerEnd, arms, padlock.seenAt - CLOCK_MARGIN, check)).not.toBeNull();
        }
    });
});

describe("sentOpens", () => {
    const locked = { Group: "ItemArms", Name: "Cuffs", Property: { LockedBy: "ExclusivePadlock" } };

    it("is true only when the packet leaves the slot without its locked item", () => {
        expect(sentOpens([locked], "ItemArms", "Cuffs", "ExclusivePadlock")).toBe(false);
        expect(sentOpens([{ ...locked, Property: {} }], "ItemArms", "Cuffs", "ExclusivePadlock")).toBe(true);
        expect(sentOpens([{ ...locked, Property: { LockedBy: "MetalPadlock" } }], "ItemArms", "Cuffs", "ExclusivePadlock")).toBe(true);
        expect(sentOpens([{ ...locked, Name: "Rope" }], "ItemArms", "Cuffs", "ExclusivePadlock")).toBe(true);
        expect(sentOpens([{ Group: "ItemArms" }], "ItemArms", "Cuffs", "ExclusivePadlock")).toBe(true);
        expect(sentOpens([], "ItemArms", "Cuffs", "ExclusivePadlock")).toBe(true);
    });

    it("ignores the other slots of a packet about one item", () => {
        expect(sentOpens([{ Group: "ItemLegs" }], "ItemArms", "Cuffs", "ExclusivePadlock", "ItemLegs")).toBe(false);
        expect(sentOpens([{ Group: "ItemArms" }], "ItemArms", "Cuffs", "ExclusivePadlock", "ItemArms")).toBe(true);
    });
});

describe("tighterConfig with two timers", () => {
    const [early, late] = ["2026-01-02T00:00:00.000Z", "2026-01-08T00:00:00.000Z"];

    it("keeps both timers when one of them was removed or the switch turned off", () => {
        const old = { unlockTime: early, realTime: late, onlineTimer: true, bothTimers: true };
        expect(tighterConfig(old, { unlockTime: early })).toEqual(old);
        expect(tighterConfig(old, { ...old, realTime: early })).toEqual(old);
    });

    it("drops a second timer that would open it sooner", () => {
        const old = { unlockTime: late, onlineTimer: true };
        expect(tighterConfig(old, { ...old, realTime: early })).toEqual(old);
    });

    it("leaves no timer when the first one is gone", () => {
        const old = { unlockTime: late, realTime: late, onlineTimer: true };
        expect(tighterConfig(old, { realTime: early, onlineTimer: true })).toEqual({ onlineTimer: true });
    });
});
