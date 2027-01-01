import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_RELATIONSHIP, PutRole } from "@/core/roles";
import type { ModStorage } from "@/core/types";

type Handler = (data: unknown, sender: { memberNumber: number; name: string; character?: unknown }) => unknown;
const state = vi.hoisted(() => ({
    padlock: {} as ModStorage["padlock"],
    cooldown: { active: false },
    settingsLocked: false,
    handlers: new Map<string, Handler>(),
    answer: undefined as ((accepted: boolean) => void) | undefined,
    send: vi.fn(),
    push: vi.fn()
}));
vi.mock("@/storage", () => ({ modStorage: { padlock: state.padlock }, storageOf: () => ({ padlock: state.padlock }), saveStorage: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/characters", () => ({ nickname: () => "X" }));
vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), onRequest: (name: string, _: unknown, run: Handler) => state.handlers.set(name, run), sendPacket: state.send }));
vi.mock("@/features/padlock/clock", () => ({ eventTime: () => 0, trustedNow: () => 0 }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/guards", () => ({ restoreCooldown: state.cooldown, runInternal: (fn: () => unknown) => fn() }));
vi.mock("@/features/padlock/lockItem", () => ({ scheduleAppearancePush: state.push }));
vi.mock("@/features/padlock/chatNotice", () => ({ chatNotice: vi.fn() }));
vi.mock("@/features/padlock/relations", () => ({ relationshipWithPlayer: (member: number) => ({ ...NO_RELATIONSHIP, isOwner: member === 1, isLover: member === 2 }) }));
vi.mock("@/features/padlock/strict/ownerSettings", () => ({ playerSettingsLocked: () => state.settingsLocked }));
vi.mock("@/features/padlock/strict/consent", () => ({
    pendingAnswers: () => ({ settle: vi.fn() }),
    requestConsent: vi.fn(),
    askConsent: () => new Promise<boolean>((resolve) => { state.answer = resolve; })
}));

const { putPausedSlotsBack, putSlotsBack, slotsBeforeChange } = await import("@/features/padlock/enforcement/slotLock");
const { playerSlotLockedFor } = await import("@/features/padlock/registry");
const { playerSlotsLocked, registerSlotLock, setPlayerSlots } = await import("@/features/padlock/strict/slotLock");

const [OWNER, LOVER, STRANGER, SELF] = [1, 2, 3, 42];
const worn = (group: string, name: string) => ({ Asset: { Name: name, Group: { Name: group } } }) as unknown as Item;
const names = () => Player.Appearance.map((item) => item.Asset.Name);
const ask = (member: number, groups: unknown) => state.handlers.get("lockSlots")!({ groups }, { memberNumber: member, name: "X", character: { MemberNumber: member } });

beforeEach(() => {
    for (const key of Object.keys(state.padlock) as (keyof ModStorage["padlock"])[]) delete state.padlock[key];
    Object.assign(state.padlock, { enabled: true, locks: { ItemArms: { item: { name: "Cuffs" }, owner: 9 } }, slotLock: { groups: ["ItemArms", "ItemLegs"] } });
    state.cooldown.active = false;
    state.settingsLocked = false;
    state.push.mockClear();
    vi.stubGlobal("Player", { MemberNumber: SELF, Appearance: [worn("ItemArms", "Cuffs"), worn("ItemLegs", "Rope")] });
    vi.stubGlobal("CharacterRefresh", vi.fn());
    vi.stubGlobal("AssetGroupGet", () => null);
    vi.stubGlobal("InventoryGet", (_: unknown, group: string) => Player.Appearance.find((item) => item.Asset.Group.Name === group) ?? null);
    registerSlotLock();
});

function change(member: number, run: () => void): boolean {
    const kept = slotsBeforeChange(member);
    run();
    return putSlotsBack(kept);
}
const untie = () => { Player.Appearance = Player.Appearance.filter((item) => item.Asset.Name !== "Rope"); };

describe("what others change in a locked slot", () => {
    it("puts back a removed or swapped item", () => {
        expect(change(STRANGER, untie)).toBe(true);
        expect(change(STRANGER, () => { untie(); Player.Appearance.push(worn("ItemLegs", "Ribbon")); })).toBe(true);
        expect(names()).toEqual(["Cuffs", "Rope"]);
    });

    it("leaves the padlocked slot to the padlock", () => {
        expect(change(STRANGER, () => { Player.Appearance = [worn("ItemLegs", "Rope")]; })).toBe(false);
    });

    it.each([
        ["the owner", OWNER, {}],
        ["whoever set it", STRANGER, { slotLock: { groups: ["ItemLegs"], by: { member: STRANGER, name: "X" } } }],
        ["the chosen role", LOVER, { slotsRole: PutRole.LOVER }],
        ["a listed member", STRANGER, { slotsMembers: [STRANGER] }],
        ["anyone when public", STRANGER, { slotsRole: PutRole.PUBLIC }]
    ])("lets %s untie", (_, member, options) => {
        Object.assign(state.padlock, options);
        expect(change(member, untie)).toBe(false);
        expect(names()).toEqual(["Cuffs"]);
    });

    it("still holds the wearer listed among the members", () => {
        state.padlock.slotsMembers = [SELF];
        expect(playerSlotLockedFor(SELF, "ItemLegs")).toBe(true);
    });

    it("lets go when the same change opens the last padlock", () => {
        expect(change(STRANGER, () => { Player.Appearance = []; state.padlock.locks = {}; })).toBe(false);
        expect(names()).toEqual([]);
    });

    it("waits for the end of a pause, unless someone allowed changed it since", () => {
        state.cooldown.active = true;
        expect(change(STRANGER, untie)).toBe(false);
        state.cooldown.active = false;
        putPausedSlotsBack();
        expect(names()).toEqual(["Cuffs", "Rope"]);
        state.cooldown.active = true;
        change(STRANGER, untie);
        change(OWNER, () => {});
        state.cooldown.active = false;
        putPausedSlotsBack();
        expect(names()).toEqual(["Cuffs"]);
    });
});

describe("choosing the slots", () => {
    it("is closed to the wearer while padlocked or when someone else chose", () => {
        expect(playerSlotsLocked()).toBe(true);
        state.padlock.locks = {};
        expect(playerSlotsLocked()).toBe(false);
        setPlayerSlots(["ItemLegs", "ItemFeet"], { member: OWNER, name: "X" });
        expect(playerSlotsLocked()).toBe(true);
    });

    it("applies the owner's choice at once, refuses strangers and bad slots", () => {
        expect(ask(STRANGER, [])).toEqual({ result: "refused" });
        expect(ask(OWNER, ["Cloth"])).toEqual({ result: "refused" });
        expect(ask(OWNER, ["ItemFeet"])).toEqual({ result: "ok" });
        expect(state.padlock.slotLock).toEqual({ groups: ["ItemFeet"], by: { member: OWNER, name: "X" } });
    });

    it("asks the wearer to lock more, not to release", async () => {
        state.padlock.changesRole = PutRole.LOVER;
        expect(ask(LOVER, ["ItemLegs"])).toEqual({ result: "ok" });
        expect(ask(LOVER, ["ItemLegs", "ItemFeet"])).toEqual({ result: "pending" });
        expect(state.padlock.slotLock?.groups).toEqual(["ItemLegs"]);
        state.answer!(true);
        await vi.waitFor(() => expect(state.send).toHaveBeenCalledWith("lockSlotsAnswer", { slots: "ItemLegs,ItemFeet", accepted: true }, LOVER));
        expect(state.padlock.slotLock).toEqual({ groups: ["ItemLegs", "ItemFeet"], by: { member: LOVER, name: "X" } });
        state.settingsLocked = true;
        expect(ask(LOVER, [])).toEqual({ result: "refused" });
    });
});
