import { describe, expect, it } from "vitest";
import { forgetPadlocks, LEDGER_EXPIRY_MS, markLost, observeWearer, openWearer, pruneLedger, sanitizeLedger, SEEN_REFRESH_MS, touchWearer, type LedgerState } from "@/core/ledger";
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

    it("keeps a sole-key padlock as strict as first seen, unless the player just changed it", () => {
        const strict = { soleKey: true, memberNumbers: [5], unlockTime: new Date(5000).toISOString(), minimumRole: KeyHolderRole.OWNER };
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: strict }], 1000).state;
        const loose = { memberNumbers: [5, 42], unlockTime: new Date(100).toISOString(), minimumRole: KeyHolderRole.PUBLIC, combination: { type: "pin" as const } };
        const config = observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: loose }], 2000).state["42"].padlocks.ItemArms?.config;
        expect(config).toEqual(strict);
        expect(observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: loose }], 2000, { otherOwner: true }).state["42"].padlocks.ItemArms?.config).toEqual(loose);
        const rebased = touchWearer(first, 42, 1500, true);
        expect(observeWearer(rebased, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: loose }], 2000).state["42"].padlocks.ItemArms?.config).toEqual(loose);
        const later = { ...strict, unlockTime: new Date(9000).toISOString() };
        expect(observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: later }], 2000).state["42"].padlocks.ItemArms?.config?.unlockTime).toBe(later.unlockTime);
    });

    it("keeps the player's own padlock as strict as first seen, whatever the wearer's save says", () => {
        const set = { memberNumbers: [5], unlockTime: new Date(5000).toISOString(), minimumRole: KeyHolderRole.OWNER };
        const mine = { group: arms, item: "Cuffs", placedBy: 7 };
        const first = observeWearer({}, 42, "Alice", [arms], [{ ...mine, config: set }], 1000, { me: 7 }).state;
        const loose = { memberNumbers: [5, 42], unlockTime: new Date(100).toISOString(), minimumRole: KeyHolderRole.PUBLIC };
        const seen = (state: typeof first, options = { me: 7 }) =>
            observeWearer(state, 42, "Alice", [arms], [{ ...mine, config: loose }], 2000, options).state["42"].padlocks.ItemArms?.config;
        expect(seen(first)).toEqual(set);
        expect(seen(first, { me: 7, otherOwner: true } as never)).toEqual(set);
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

    it("keeps the base lock first seen on a sole-key padlock", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", baseLock: BaseLock.EXCLUSIVE, config: { soleKey: true } }], 1000).state;
        const { state } = observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", baseLock: BaseLock.LOVERS, config: { soleKey: true } }], 2000);
        expect(state["42"].padlocks.ItemArms?.baseLock).toBe(BaseLock.EXCLUSIVE);
    });

    it("keeps receipts and a strict watch, even with no padlock left", () => {
        const first = touchWearer(observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state, 42, 1500);
        const { state, touched } = observeWearer(first, 42, "Alice", [], [], 2000, { strict: { permanent: true } });
        expect(touched).toEqual([1500]);
        expect(state["42"]).toMatchObject({ padlocks: {}, touched: [1500], strict: { permanent: true } });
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

describe("forgetPadlocks", () => {
    it("removes padlocks and empty wearers", () => {
        const state = observeWearer({}, 7, "Bob", [arms], [{ group: arms, item: "Cuffs" }], 1).state;
        expect(forgetPadlocks(state, 7, [arms])).toEqual({});
        expect(forgetPadlocks(state, 8, [arms])).toBe(state);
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
    const check = (padlock: { seenAt: number; config?: object }) => ({
        wearer: 42, me: 7, now: 6000, lovers: [], assetExists: true, placedBy: 7, config: padlock.config, touched: []
    });
    const timerEnd: PadlockEvent[] = [{ t: 5000, kind: "unlocked_timer", group: "ItemArms" }];
    const unlockTime = new Date(5000).toISOString();

    it("accepts the timer the player set after putting the padlock on", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: {}, placedBy: 7 }], 1000).state;
        const padlock = observeWearer(first, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: { unlockTime }, placedBy: 7 }], 2000).state["42"].padlocks.ItemArms!;
        expect(findPossibleRemoval(timerEnd, arms, padlock.seenAt - CLOCK_MARGIN, check(padlock))).not.toBeNull();
    });

    it("accepts it on a sole-key padlock too, and refuses a timer the wearer added herself", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs", config: { soleKey: true }, placedBy: 7 }], 1000).state;
        const timed = [{ group: arms, item: "Cuffs", config: { soleKey: true, unlockTime }, placedBy: 7 }];
        const set = observeWearer(touchWearer(first, 42, 1500, true), 42, "Alice", [arms], timed, 2000).state["42"].padlocks.ItemArms!;
        expect(findPossibleRemoval(timerEnd, arms, set.seenAt - CLOCK_MARGIN, check(set))).not.toBeNull();
        const forged = observeWearer(first, 42, "Alice", [arms], timed, 2000).state["42"].padlocks.ItemArms!;
        expect(findPossibleRemoval(timerEnd, arms, forged.seenAt - CLOCK_MARGIN, check(forged))).toBeNull();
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
