import { describe, expect, it } from "vitest";
import { forgetPadlocks, LEDGER_EXPIRY_MS, observeWearer, pruneLedger, sanitizeLedger, SEEN_REFRESH_MS, type LedgerState } from "@/core/ledger";
import { BaseLock } from "@/core/roles";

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

    it("does not report a padlock that is still worn but whose key we lost", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state;
        const { state, missing } = observeWearer(first, 42, "Alice", [arms], [], 2000);
        expect(missing).toEqual([]);
        expect(state["42"]).toBeUndefined();
    });

    it("reports everything when the wearer shows up with no padlock at all", () => {
        const first = observeWearer({}, 42, "Alice", [arms], [{ group: arms, item: "Cuffs" }], 1000).state;
        expect(observeWearer(first, 42, "Alice", [], [], 2000).missing).toHaveLength(1);
    });

    it("keeps only the most recently seen wearers", () => {
        let state: LedgerState = {};
        for (let n = 1; n <= 4; n++) state = observeWearer(state, n, `W${n}`, [arms], [{ group: arms, item: "Cuffs" }], n, 2).state;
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
