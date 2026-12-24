import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ padlock: {} as Record<string, unknown>, groups: [] as string[], lockOutfit: false, cooldown: { active: false } }));
vi.mock("@/storage", () => ({ modStorage: { padlock: state.padlock }, schedulePersist: vi.fn() }));
vi.mock("@/features/padlock/guards", () => ({ restoreCooldown: state.cooldown, runInternal: (fn: () => unknown) => fn() }));
const push = vi.fn();
vi.mock("@/features/padlock/lockItem", () => ({ scheduleAppearancePush: push }));
vi.mock("@/features/padlock/registry", () => ({ playerLockGroups: () => state.groups, getPadlockSettings: () => ({ lockOutfit: state.lockOutfit }) }));

const { rememberProtectedClothes, restoreProtectedClothes } = await import("@/features/padlock/enforcement/outfitLock");

const worn = (group: string, name: string) => ({ Asset: { Name: name, Group: { Name: group, Category: "Appearance" } } });

describe("clothes BC drops at login", () => {
    const player = { Appearance: [] as ReturnType<typeof worn>[] };
    const names = () => player.Appearance.map((item) => item.Asset.Name);
    beforeEach(() => {
        push.mockClear();
        for (const key of Object.keys(state.padlock)) delete state.padlock[key];
        Object.assign(state.padlock, { enabled: true });
        state.cooldown.active = false;
        Object.assign(state, { groups: ["ItemArms"], lockOutfit: false });
        player.Appearance = [worn("Hat", "GiftedHat"), worn("Cloth", "GiftedDress")];
        Object.assign(globalThis, {
            Player: player,
            CharacterRefresh: vi.fn(),
            InventoryGet: (_: unknown, group: string) => player.Appearance.find((item) => item.Asset.Group.Name === group) ?? null,
            ServerAppearanceBundle: (items: ReturnType<typeof worn>[]) => items.map((item) => ({ Group: item.Asset.Group.Name, Name: item.Asset.Name })),
            ServerBundledItemToAppearanceItem: (_: unknown, bundle: { Group: string; Name: string }) => worn(bundle.Group, bundle.Name)
        });
    });

    it.each([
        ["Lock the outfit", () => { state.lockOutfit = true; }],
        ["Block changing clothes", () => { state.padlock.clothChangesOff = true; }]
    ])("%s: puts them back and sends them at once", (_, turnOn) => {
        turnOn();
        rememberProtectedClothes();
        player.Appearance = [worn("Cloth", "KeyholderDress")];
        restoreProtectedClothes();
        expect(names()).toEqual(["KeyholderDress", "GiftedHat"]);
        expect(push).toHaveBeenCalledExactlyOnceWith(0, "all");
    });

    it.each([
        ["both options off", () => {}],
        ["no padlock left", () => { state.padlock.clothChangesOff = true; state.groups = []; }]
    ])("%s: leaves the clothes to BC", (_, setUp) => {
        setUp();
        rememberProtectedClothes();
        player.Appearance = [];
        restoreProtectedClothes();
        expect(names()).toEqual([]);
        expect(push).not.toHaveBeenCalled();
    });

    it.each([
        ["Lock the outfit", () => { state.lockOutfit = true; }, ["GiftedHat", "GiftedDress"]],
        ["Block changing clothes", () => { state.padlock.clothChangesOff = true; }, []]
    ])("%s: clothes others removed during a pause", (_, turnOn, expected) => {
        turnOn();
        rememberProtectedClothes();
        state.cooldown.active = true;
        player.Appearance = [];
        rememberProtectedClothes();
        state.cooldown.active = false;
        restoreProtectedClothes();
        expect(names()).toEqual(expected);
    });
});
