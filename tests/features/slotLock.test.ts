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
    push: vi.fn(),
    action: vi.fn(),
    notice: vi.fn(),
    now: 0
}));
vi.mock("@/storage", () => ({ modStorage: { padlock: state.padlock }, storageOf: () => ({ padlock: state.padlock }), saveStorage: vi.fn(), scheduleSave: vi.fn(), schedulePersist: vi.fn() }));
vi.mock("@/i18n", () => ({ t: (key: string, params?: { slots?: string }) => key.startsWith("lock_slots.changed") ? `${key} ${params?.slots}` : key, languageTag: () => "en" }));
vi.mock("@/sdk/characters", () => ({ nickname: () => "X", itemDisplayName: (item: Item) => item.Asset.Name, knownName: () => "X" }));
vi.mock("@/sdk/messaging", () => ({ onPacket: vi.fn(), onRequest: (name: string, _: unknown, run: Handler) => state.handlers.set(name, run), sendPacket: state.send, sendAction: state.action }));
vi.mock("@/features/padlock/clock", () => ({ eventTime: () => state.now, trustedNow: () => state.now }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/guards", () => ({ restoreCooldown: state.cooldown, runInternal: (fn: () => unknown) => fn() }));
vi.mock("@/features/padlock/lockItem", () => ({ scheduleAppearancePush: state.push }));
vi.mock("@/features/padlock/chatNotice", () => ({ chatNotice: state.notice }));
vi.mock("@/features/padlock/relations", () => ({ relationshipWithPlayer: (member: number) => ({ ...NO_RELATIONSHIP, isOwner: member === 1, isLover: member === 2 }) }));
vi.mock("@/features/padlock/strict/ownerSettings", () => ({ playerSettingsLocked: () => state.settingsLocked }));
vi.mock("@/features/padlock/strict/consent", () => ({
    pendingAnswers: () => ({ settle: vi.fn() }),
    requestConsent: vi.fn(),
    askConsent: () => new Promise<boolean>((resolve) => { state.answer = resolve; })
}));

const { expireSlotTimers, putPausedSlotsBack, putSlotsBack, slotsBeforeChange } = await import("@/features/padlock/enforcement/slotLock");
const { trackOnlineTime } = await import("@/features/padlock/enforcement/onlineTimer");
const { playerSlotLockedFor } = await import("@/features/padlock/registry");
const { playerSlotsLocked, registerSlotLock, setPlayerSlots } = await import("@/features/padlock/strict/slotLock");

const [OWNER, LOVER, STRANGER, SELF] = [1, 2, 3, 42];
const worn = (group: string, name: string) => ({ Asset: { Name: name, Group: { Name: group } } }) as unknown as Item;
const names = () => Player.Appearance.map((item) => item.Asset.Name);
const ask = (member: number, groups: unknown, timer = {}) => state.handlers.get("lockSlots")!({ groups, ...timer }, { memberNumber: member, name: "X", character: { MemberNumber: member } });

beforeEach(() => {
    for (const key of Object.keys(state.padlock) as (keyof ModStorage["padlock"])[]) delete state.padlock[key];
    Object.assign(state.padlock, { enabled: true, locks: { ItemArms: { item: { name: "Cuffs" }, owner: 9 } }, slotLock: { groups: ["ItemArms", "ItemLegs"] } });
    state.cooldown.active = false;
    state.settingsLocked = false;
    for (const spy of [state.push, state.action, state.notice]) spy.mockClear();
    state.now = 0;
    vi.stubGlobal("Player", { MemberNumber: SELF, Appearance: [worn("ItemArms", "Cuffs"), worn("ItemLegs", "Rope")] });
    vi.stubGlobal("CharacterRefresh", vi.fn());
    vi.stubGlobal("ServerIsConnected", true);
    vi.stubGlobal("ServerPlayerIsInChatRoom", () => true);
    vi.stubGlobal("InventoryRemove", (_: unknown, group: string) => { Player.Appearance = Player.Appearance.filter((item) => item.Asset.Group.Name !== group); });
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
        setPlayerSlots({ groups: ["ItemLegs", "ItemFeet"] }, { member: OWNER, name: "X" });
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

describe("the timer of each slot", () => {
    const HOUR = 3_600_000;
    const at = (hours: number) => new Date(hours * HOUR).toISOString();
    const lock = (timers: object, groups = ["ItemArms", "ItemLegs"]) => { state.padlock.slotLock = { groups, timers } as never; };

    it("frees only the slot that ended, and leaves its item on", () => {
        lock({ ItemLegs: { unlockTime: at(1) }, ItemFeet: { unlockTime: at(2) } }, ["ItemLegs", "ItemFeet", "ItemNeck"]);
        state.padlock.slotLock!.by = { member: OWNER, name: "X" };
        expireSlotTimers();
        expect(playerSlotLockedFor(SELF, "ItemLegs")).toBe(true);
        state.now = HOUR;
        expireSlotTimers();
        expect(state.padlock.slotLock).toEqual({ groups: ["ItemFeet", "ItemNeck"], timers: { ItemFeet: { unlockTime: at(2) } }, by: { member: OWNER, name: "X" } });
        expect(names()).toEqual(["Cuffs", "Rope"]);
        expect(state.action.mock.calls).toEqual([["room.slots_freed"]]);
        state.now = 9 * HOUR;
        expireSlotTimers();
        expect(state.padlock.slotLock).toEqual({ groups: ["ItemNeck"], by: { member: OWNER, name: "X" } });
    });

    it("takes off only what has no lock and asked for it", () => {
        state.now = HOUR;
        Player.Appearance.push({ ...worn("ItemFeet", "Chains"), Property: { LockedBy: "OwnerPadlock" } } as Item, worn("ItemNeck", "Collar"));
        const over = { unlockTime: at(1), removeOnTimer: true };
        lock({ ItemArms: over, ItemLegs: over, ItemFeet: over, ItemNeck: { unlockTime: at(1) } }, ["ItemArms", "ItemLegs", "ItemFeet", "ItemNeck"]);
        expireSlotTimers();
        expect(names()).toEqual(["Cuffs", "Chains", "Collar"]);
        expect(state.push).toHaveBeenCalledWith(250, ["ItemLegs"]);
        expect(state.padlock.slotLock).toBeUndefined();
    });

    it("takes nothing off a free wearer, and only tells them", () => {
        state.now = HOUR;
        state.padlock.locks = {};
        lock({ ItemLegs: { unlockTime: at(1), removeOnTimer: true } }, ["ItemLegs"]);
        expireSlotTimers();
        expect(state.padlock.slotLock).toBeUndefined();
        expect(names()).toEqual(["Cuffs", "Rope"]);
        expect(state.action).not.toHaveBeenCalled();
        expect(state.notice).toHaveBeenCalledWith("room.slots_freed");
    });

    it("doesn't count time offline when online only", () => {
        lock({ ItemArms: { unlockTime: at(9) }, ItemLegs: { unlockTime: at(2), onlineTimer: true } });
        trackOnlineTime();
        state.now = 5 * HOUR;
        vi.stubGlobal("ServerIsConnected", false);
        expireSlotTimers();
        vi.stubGlobal("ServerIsConnected", true);
        trackOnlineTime();
        expireSlotTimers();
        expect(state.padlock.slotLock?.timers).toEqual({ ItemArms: { unlockTime: at(9) }, ItemLegs: { unlockTime: at(7), onlineTimer: true } });
    });

    it("lets a permitted person shorten one, but asks the wearer to make any longer", async () => {
        state.padlock.changesRole = PutRole.LOVER;
        lock({ ItemLegs: { unlockTime: at(5) } });
        const timers = { ItemArms: { unlockTime: at(8) }, ItemLegs: { unlockTime: at(3) } };
        expect(ask(LOVER, ["ItemArms", "ItemLegs"], { timers })).toEqual({ result: "ok" });
        expect(state.padlock.slotLock).toEqual({ groups: ["ItemArms", "ItemLegs"], timers });
        for (const ItemLegs of [undefined, { unlockTime: "soon" }, { unlockTime: at(4) }, { unlockTime: at(3), onlineTimer: true }]) {
            state.send.mockClear();
            expect(ask(LOVER, ["ItemArms", "ItemLegs"], { timers: { ...timers, ItemLegs } })).toEqual({ result: "pending" });
            state.answer!(false);
            await vi.waitFor(() => expect(state.send).toHaveBeenCalledWith("lockSlotsAnswer", { slots: "ItemArms,ItemLegs", accepted: false }, LOVER));
        }
        expect(state.padlock.slotLock?.timers).toEqual(timers);
    });

    it("tells the wearer the end of each slot, unless it is hidden", () => {
        ask(OWNER, ["ItemArms", "ItemLegs", "ItemFeet"], { timers: { ItemLegs: { unlockTime: at(3) }, ItemFeet: { unlockTime: at(3), hideTimer: true } } });
        const text = state.notice.mock.lastCall![0] as string;
        expect(text).toMatch(/ItemArms \(.*no_timer\); ItemLegs \(.*1970.*\); ItemFeet \(.*timer_hidden\)$/);
        expect(text.match(/1970/g)).toHaveLength(1);
    });
});
