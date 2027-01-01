import { describe, expect, it } from "vitest";
import { STRICT_MARK_VALUE } from "@/config";
import { guardAccountUpdate, type AccountGuard } from "@/core/accountGuard";

const guard: AccountGuard = { key: "MOD", saved: "ours", backupKey: "Copy", backup: null, markKey: "Mark", permanent: false };

describe("guardAccountUpdate", () => {
    it("lets the mod's own save and other keys through", () => {
        const data = { "ExtensionSettings.MOD": "ours", "ExtensionSettings.OTHER": "x", Money: 5 };
        expect(guardAccountUpdate(data, guard)).toEqual({ saveEdited: false, backupDropped: false, markDropped: false });
        expect(data).toEqual({ "ExtensionSettings.MOD": "ours", "ExtensionSettings.OTHER": "x", Money: 5 });
    });

    it("puts the save back when another value is sent", () => {
        const data: Record<string, unknown> = { "ExtensionSettings.MOD": "edited", "ExtensionSettings.OTHER": "x" };
        expect(guardAccountUpdate(data, guard).saveEdited).toBe(true);
        expect(data).toEqual({ "ExtensionSettings.MOD": "ours", "ExtensionSettings.OTHER": "x" });
    });

    it("puts the save back in a whole ExtensionSettings object, even when removed", () => {
        const settings = { OTHER: "x" };
        const data: Record<string, unknown> = { ExtensionSettings: settings };
        expect(guardAccountUpdate(data, guard).saveEdited).toBe(true);
        expect(data.ExtensionSettings).toEqual({ OTHER: "x", MOD: "ours" });
        expect(settings).toEqual({ OTHER: "x" });
    });

    it("does nothing before the save is known", () => {
        const data = { "ExtensionSettings.MOD": "anything" };
        expect(guardAccountUpdate(data, { ...guard, saved: null }).saveEdited).toBe(false);
        expect(data["ExtensionSettings.MOD"]).toBe("anything");
    });

    it("keeps the backup in OnlineSettings", () => {
        const withBackup = { ...guard, backup: "copy" };
        const whole: Record<string, unknown> = { OnlineSettings: { A: 1 } };
        expect(guardAccountUpdate(whole, withBackup)).toEqual({ saveEdited: false, backupDropped: true, markDropped: false });
        expect(whole.OnlineSettings).toEqual({ A: 1, Copy: "copy" });
        const dotted: Record<string, unknown> = { "OnlineSettings.Copy": "edited" };
        expect(guardAccountUpdate(dotted, withBackup).backupDropped).toBe(true);
        expect(dotted).toEqual({ "OnlineSettings.Copy": "copy" });
        const extension = { ExtensionSettings: { Copy: null } };
        expect(guardAccountUpdate(extension, withBackup).backupDropped).toBe(false);
        expect(extension.ExtensionSettings.Copy).toBeNull();
        const kept = { OnlineSettings: { Copy: "copy" } };
        expect(guardAccountUpdate(kept, withBackup).backupDropped).toBe(false);
    });

    it("keeps the permanent strict mark", () => {
        const data: Record<string, unknown> = { OnlineSharedSettings: { A: 1 } };
        expect(guardAccountUpdate(data, { ...guard, permanent: true }).markDropped).toBe(true);
        expect(data.OnlineSharedSettings).toEqual({ A: 1, Mark: STRICT_MARK_VALUE });
        const kept = { OnlineSharedSettings: { Mark: STRICT_MARK_VALUE } };
        expect(guardAccountUpdate(kept, { ...guard, permanent: true }).markDropped).toBe(false);
        const free: Record<string, unknown> = { OnlineSharedSettings: {} };
        expect(guardAccountUpdate(free, guard).markDropped).toBe(false);
    });

    it("drops a whole field that is not an object", () => {
        for (const bad of [null, "x", [], 3]) {
            const data: Record<string, unknown> = { ExtensionSettings: bad, Money: 1 };
            expect(guardAccountUpdate(data, guard).saveEdited).toBe(true);
            expect(data).toEqual({ Money: 1 });
            const shared: Record<string, unknown> = { OnlineSharedSettings: bad };
            expect(guardAccountUpdate(shared, { ...guard, permanent: true }).markDropped).toBe(true);
            expect(shared).toEqual({});
        }
    });

    it("keeps the dotted mark", () => {
        const data: Record<string, unknown> = { "OnlineSharedSettings.Mark": null };
        expect(guardAccountUpdate(data, { ...guard, permanent: true }).markDropped).toBe(true);
        expect(data).toEqual({ "OnlineSharedSettings.Mark": STRICT_MARK_VALUE });
    });

    it("ignores non-object payloads", () => {
        expect(guardAccountUpdate("x", guard)).toEqual({ saveEdited: false, backupDropped: false, markDropped: false });
        expect(guardAccountUpdate(null, guard)).toEqual({ saveEdited: false, backupDropped: false, markDropped: false });
    });
});
