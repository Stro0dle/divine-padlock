import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Hook = (args: any[], next: (args: any[]) => any) => any;
const hooks = new Map<string, Hook>();
const priorities = new Map<string, number>();
const approveHooks: Hook[] = [];
const save = vi.hoisted(() => ({ value: null as string | null }));
const outfit = vi.hoisted(() => ({ locked: false, clicked: true }));
const slots = vi.hoisted(() => ({ held: [] as string[], forOthers: [] as string[] }));

vi.mock("@/sdk/hooks", () => ({
    HookPriority: { TOP: 0, OVERRIDE_BEHAVIOR: 1, ADD_BEHAVIOR: 2 },
    createScopeFlag: () => {
        let depth = 0;
        return {
            get active() { return depth > 0; },
            run: <T>(fn: () => T) => { depth++; try { return fn(); } finally { depth--; } }
        };
    },
    hook: (name: string, priority: number, callback: Hook) => {
        if (name === "ServerSend" && priority < 0) approveHooks.push(callback);
        hooks.set(name, callback);
    },
    hookLoose: (name: string, priority: number, callback: Hook) => {
        hooks.set(name, callback);
        priorities.set(name, priority);
    },
    hookOptional: (name: string, priority: number, callback: Hook) => {
        hooks.set(name, callback);
        priorities.set(name, priority);
        return true;
    }
}));
vi.mock("@/features/remoteControl/state", () => ({ remoteControlState: { interacting: false } }));
vi.mock("@/storage", () => ({
    modStorage: { padlock: { enabled: true, strict: true, antiGarbleOff: true, antiDeafOff: true } },
    storageOf: () => ({ padlock: { enabled: true, locks: { ItemArms: {}, ItemMouth: {}, ItemEars: {} } } }),
    saveWasEdited: () => false,
    lastSavedValue: () => save.value,
    lastBackupValue: () => null,
    keepSavedValue: vi.fn(),
    repairSave: vi.fn()
}));
vi.mock("@/features/padlock/enforcement/enforcement", () => ({ scheduleRestore: vi.fn() }));
vi.mock("@/features/padlock/enforcement/slotLock", () => ({ forgetPausedSlots: vi.fn() }));
vi.mock("@/features/padlock/eventLog", () => ({ logPadlockEvent: vi.fn() }));
vi.mock("@/features/padlock/guards", () => ({
    hadRecentTrustedClick: () => outfit.clicked,
    installTrustedClickTracker: vi.fn(),
    isExternalContext: () => true,
    notifyBypassAttempt: vi.fn(),
    restoreCooldown: { active: false },
    safewordAction: { run: (fn: () => unknown) => fn() }
}));
vi.mock("@/features/padlock/registry", () => ({
    getPadlockSettings: () => ({ preventCheatButtons: true, item: { name: "LeatherCuffs" } }),
    hasKeyToPadlock: () => false,
    outfitLockedFor: () => outfit.locked,
    slotHeld: (_: unknown, group: string) => slots.held.includes(group),
    slotLockedFor: (_actor: unknown, _wearer: unknown, group: string) => slots.forOthers.includes(group),
    playerLockGroups: () => ["ItemArms"],
    playerCheatsBlocked: () => false,
    storedTimerConfig: () => null
}));
vi.mock("@/features/padlock/strict/collarLock", () => ({ breakRefusal: () => null }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn() } }));
vi.mock("@/sdk/characters", () => ({ findCharacter: () => null, nickname: () => "Tester" }));
vi.mock("@/sdk/messaging", () => ({ sendAction: vi.fn() }));

const { registerAntiCheat } = await import("@/features/padlock/antiCheat/antiCheat");
const { SAVE_KEY } = await import("@/config");
const { notifyBypassAttempt } = await import("@/features/padlock/guards");
const { modStorage } = await import("@/storage");

const senses = { gag: 0, gagFrom: "ItemMouth", deaf: 0, deafFrom: "ItemEars" };
const player = { IsPlayer: () => true, IsOwned: () => false, CanInteract: () => false, MemberNumber: 1, GetDeafLevel: () => senses.deaf };
type MessageCallback = (data: any, sender: any, msg: string, metadata: any) => unknown;
const messageHandlers: { Priority: number; Callback: MessageCallback }[] = [];
const wire: string[] = [];
class FakeWebSocket {
    send(data: unknown): void {
        wire.push(String(data));
    }
}
const socket = {
    emit(message: string, data: unknown) {
        new FakeWebSocket().send(`42${JSON.stringify([message, data])}`);
        return this;
    },
    packet(sent: { type: number; data: unknown[] }) {
        new FakeWebSocket().send(`4${sent.type}${JSON.stringify(sent.data)}`);
    }
};
const ungarbledBox = { label: "ShowUngarbledMessages", check: () => true, disabled: (disable: boolean) => disable };

beforeAll(() => {
    Object.assign(globalThis, {
        PreferenceSubscreenImmersionCheckboxes: [ungarbledBox],
        Player: player,
        CurrentScreen: "ChatRoom",
        ServerPlayerIsInChatRoom: () => true,
        ChatRoomCanLeave: () => false,
        InventoryGet: (_c: unknown, group: string) => (group === "ItemMisc" ? null : { Asset: { Name: "Previous", Group: { Name: group } }, group }),
        InventoryItemHasEffect: (item: { group: string }, effect: string) => item.group === senses.deafFrom && effect === "DeafHeavy",
        SpeechTransformGagGarbleIntensity: () => senses.gag,
        SpeechGetGagLevel: (_c: unknown, groups: string[]) => (groups.includes(senses.gagFrom) ? senses.gag : 0),
        ChatRoomRegisterMessageHandler: (handler: { Priority: number; Callback: MessageCallback }) => messageHandlers.push(handler),
        WebSocket: FakeWebSocket,
        ServerSocket: socket
    });
    registerAntiCheat();
});

describe("restraint guards", () => {
    beforeEach(() => vi.mocked(notifyBypassAttempt).mockClear());

    const cuffs = { Asset: { Group: { Name: "ItemArms" } } };
    const rope = { Asset: { Group: { Name: "ItemLegs" } } };

    it("lets a release remove everything but the d-locked item", () => {
        const next = vi.fn(() => [rope]);
        hooks.get("InventoryRemoveItems")!([player, [cuffs, rope], { refresh: true }], next);
        expect(next).toHaveBeenCalledWith([player, [rope], { refresh: true }]);
        expect(notifyBypassAttempt).toHaveBeenCalledWith("remove item button", player);
    });

    it("blocks what someone else does through the room without accusing anyone", () => {
        const unlock = vi.fn();
        const during = (event: string, data: object) => hooks.get(event)!([data], () => hooks.get("InventoryUnlock")!([player, "ItemArms"], unlock));
        during("ChatRoomMessage", { Type: "Hidden", Content: "PortalLinkFunctionUnlock", Sender: 2 });
        during("ChatRoomGameResponse", { Sender: 1 });
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
        during("ChatRoomMessage", { Type: "Hidden", Content: "PortalLinkFunctionUnlock", Sender: 1 });
        expect(notifyBypassAttempt).toHaveBeenCalledExactlyOnceWith("unlock button", player);
        expect(unlock).not.toHaveBeenCalled();
    });

    it("leaves removals without a d-locked item alone", () => {
        const next = vi.fn(() => [rope]);
        hooks.get("InventoryRemoveItems")!([player, [rope]], next);
        expect(next).toHaveBeenCalledWith([player, [rope]]);
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
    });

    describe("when removing restraints is blocked", () => {
        const legs = { Name: "ItemLegs" };
        const worn = { Asset: { Name: "Previous", Group: legs, IsRestraint: true } };
        const weaker = { Asset: { Name: "Ribbon", Group: legs, IsRestraint: true } };
        const shirt = { Asset: { Name: "Shirt", Group: { Name: "Cloth" }, IsRestraint: false } };
        const wearer = Object.assign(player, { Appearance: [worn] });
        let inventoryGet: unknown;
        const call = (fn: string, args: unknown[]) => {
            const next = vi.fn();
            hooks.get(fn)!(args, next);
            return next;
        };
        beforeEach(() => {
            modStorage.padlock.itemRemovalOff = true;
            inventoryGet = globalThis.InventoryGet;
            Object.assign(globalThis, { InventoryGet: (_c: unknown, group: string) => (group === "ItemLegs" ? worn : null) });
        });
        afterEach(() => {
            delete modStorage.padlock.itemRemovalOff;
            player.CanInteract = () => false;
            Object.assign(globalThis, { InventoryGet: inventoryGet });
        });

        it("keeps every restraint on, hands free too, clothes still come off", () => {
            expect(call("InventoryRemoveItems", [player, [cuffs, worn]])).not.toHaveBeenCalled();
            player.CanInteract = () => true;
            expect(call("InventoryRemoveItems", [player, [worn, shirt]])).toHaveBeenCalledWith([player, [shirt]]);
        });

        it("refuses to struggle out or swap, but lets new items and locks on", () => {
            expect(call("DialogStruggleStart", [player, "ActionRemove", worn, null])).not.toHaveBeenCalled();
            expect(call("StruggleMinigameStart", [player, "Strength", worn, weaker])).not.toHaveBeenCalled();
            expect(call("StruggleChatRoomStart", [worn])).not.toHaveBeenCalled();
            expect(call("DialogStruggleStart", [player, "ActionUse", null, weaker])).toHaveBeenCalledOnce();
            expect(call("DialogStruggleStart", [player, "ActionAddLock", worn, { Asset: { IsLock: true } }])).toHaveBeenCalledOnce();
            expect(call("DialogStruggleStart", [{ IsPlayer: () => false }, "ActionRemove", worn, null])).toHaveBeenCalledOnce();
        });

        it("refuses swaps made by other mods", () => {
            expect(call("InventoryWear", [player, "Ribbon", "ItemLegs"])).not.toHaveBeenCalled();
            expect(call("InventoryWear", [player, "Previous", "ItemLegs"])).toHaveBeenCalledOnce();
            expect(call("InventoryWear", [player, "Rope", "ItemFeet"])).toHaveBeenCalledOnce();
            expect(call("CharacterAppearanceSetItem", [player, "ItemLegs", weaker.Asset])).not.toHaveBeenCalled();
            expect(call("InventoryWearItems", [player, [weaker, shirt]])).toHaveBeenCalledWith([player, [shirt]]);
        });

        it("puts restraints back into a replaced appearance", () => {
            expect(call("InventoryReplaceAppearance", [wearer, [weaker, shirt]])).toHaveBeenCalledWith([player, [shirt, worn]]);
            expect(call("InventoryReplaceAppearance", [wearer, [worn, shirt]])).toHaveBeenCalledWith([player, [worn, shirt]]);
        });

        it("lets timers and same-item refreshes through", () => {
            const removed = () => expect(call("InventoryRemoveItems", [player, [worn]])).toHaveBeenCalledOnce();
            hooks.get("TimerInventoryRemove")!([], removed);
            hooks.get("CharacterAppearanceSetItem")!([player, "ItemLegs", worn.Asset], removed);
        });

        it("does nothing when off", () => {
            delete modStorage.padlock.itemRemovalOff;
            expect(call("DialogStruggleStart", [player, "ActionRemove", worn, null])).toHaveBeenCalledOnce();
            expect(call("InventoryRemoveItems", [player, [worn]])).toHaveBeenCalledOnce();
        });
    });

    describe("when a slot is locked", () => {
        const belt = { Asset: { Name: "Belt", Group: { Name: "ItemPelvis" }, IsRestraint: false } };
        const call = (fn: string, args: unknown[]) => {
            const next = vi.fn();
            hooks.get(fn)!(args, next);
            return next;
        };
        let inventoryGet: unknown;
        beforeEach(() => {
            slots.held = ["ItemPelvis"];
            inventoryGet = globalThis.InventoryGet;
            Object.assign(globalThis, { InventoryGet: (_c: unknown, group: string) => (group === "ItemPelvis" ? belt : null) });
        });
        afterEach(() => {
            Object.assign(slots, { held: [], forOthers: [] });
            Object.assign(globalThis, { InventoryGet: inventoryGet });
        });

        it("keeps what is in it on the wearer, restraint or not", () => {
            expect(call("DialogStruggleStart", [player, "ActionRemove", belt, null])).not.toHaveBeenCalled();
            expect(call("InventoryRemoveItems", [player, [belt, rope]])).toHaveBeenCalledWith([player, [rope]]);
            expect(call("InventoryWear", [player, "Other", "ItemPelvis"])).not.toHaveBeenCalled();
            expect(call("InventoryWear", [player, "Belt", "ItemPelvis"])).toHaveBeenCalledOnce();
        });

        it("stops others only where they aren't allowed", () => {
            const other = { IsPlayer: () => false };
            expect(call("DialogStruggleStart", [other, "ActionRemove", belt, null])).toHaveBeenCalledOnce();
            slots.forOthers = ["ItemPelvis"];
            expect(call("DialogStruggleStart", [other, "ActionRemove", belt, null])).not.toHaveBeenCalled();
            expect(call("DialogStruggleStart", [other, "ActionUse", null, belt])).toHaveBeenCalledOnce();
        });
    });

    it("keeps the d-locked item from being replaced", () => {
        const next = vi.fn();
        hooks.get("InventoryWear")!([player, "Asset", "ItemArms"], next);
        expect(next).not.toHaveBeenCalled();
    });

    const wear = (group: string) => {
        const next = vi.fn(() => "worn");
        hooks.get("InventoryWear")!([player, "Asset", group], next);
        return next;
    };

    it("lets other items change while restrained", () => {
        expect(wear("Cloth")).toHaveBeenCalledOnce();
        expect(wear("ItemDevices")).toHaveBeenCalledOnce();
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
    });

    it("blocks clothes changes when asked", () => {
        outfit.locked = true;
        expect(wear("Cloth")).not.toHaveBeenCalled();
        expect(wear("TailStraps")).toHaveBeenCalledOnce();
        expect(wear("ItemDevices")).toHaveBeenCalledOnce();
        outfit.locked = false;
    });

    describe("clothes changes blocked", () => {
        const garment = (name: string, group: string, color = "#fff") => ({ Asset: { Name: name, Group: { Name: group } }, Color: [color] });
        const body = garment("Large", "BodyUpper");
        const shirt = garment("Shirt", "Cloth");
        const tail = garment("Fox", "TailStraps");
        const dress = garment("Dress", "Cloth");
        const belt = garment("Belt", "ItemTorso");
        const wearer = player as unknown as { Appearance: unknown[] };
        const call = (fn: string, args: unknown[], next = vi.fn()) => {
            hooks.get(fn)!(args, next);
            return next;
        };
        beforeEach(() => {
            wearer.Appearance = [body, shirt, tail];
            outfit.locked = true;
            Object.assign(globalThis, { CurrentScreen: "ChatRoom" });
        });
        afterEach(() => {
            outfit.locked = false;
            outfit.clicked = true;
        });

        it("keeps clothes on, tails and items still come off", () => {
            expect(call("InventoryRemoveItems", [player, [shirt, tail, belt]])).toHaveBeenCalledWith([player, [tail, belt]]);
            expect(call("InventoryRemoveItems", [player, shirt])).not.toHaveBeenCalled();
            expect(notifyBypassAttempt).toHaveBeenCalled();
        });

        it("refuses new clothes on every path", () => {
            expect(call("InventoryWear", [player, "Dress", "Cloth"])).not.toHaveBeenCalled();
            expect(call("CharacterAppearanceSetItem", [player, "Cloth", dress.Asset])).not.toHaveBeenCalled();
            expect(call("InventoryWearItems", [player, [dress, belt]])).toHaveBeenCalledWith([player, [belt]]);
        });

        it("puts the worn clothes back into a loaded outfit, body included", () => {
            const put = vi.fn();
            call("InventoryReplaceAppearance", [player, [garment("Small", "BodyUpper"), dress, belt]], vi.fn(([, items]) => {
                wearer.Appearance = [];
                call("InventoryWearItems", [player, items], put);
            }));
            expect(put).toHaveBeenCalledWith([player, [belt, body, shirt]]);
        });

        it("lets an outfit with the same clothes load", () => {
            const same = [body, garment("Shirt", "Cloth"), belt].map((item, index) => (index === 1 ? { ...item, Asset: shirt.Asset } : item));
            expect(call("InventoryReplaceAppearance", [player, same])).toHaveBeenCalledWith([player, same]);
            expect(notifyBypassAttempt).not.toHaveBeenCalled();
        });

        it("leaves an open wardrobe, animations and other characters alone", () => {
            expect(call("InventoryRemoveItems", [{ IsPlayer: () => false }, [shirt]])).toHaveBeenCalledOnce();
            Object.assign(globalThis, { CurrentScreen: "Appearance" });
            expect(call("InventoryRemoveItems", [player, [shirt]])).toHaveBeenCalledOnce();
            Object.assign(globalThis, { CurrentScreen: "ChatRoom" });
            outfit.clicked = false;
            expect(call("InventoryRemoveItems", [player, [shirt]])).toHaveBeenCalledOnce();
        });

    });
});

describe("force-leave guard", () => {
    beforeEach(() => vi.mocked(notifyBypassAttempt).mockClear());

    const leave = () => {
        const next = vi.fn();
        hooks.get("ChatRoomLeave")!([], next);
        return next;
    };

    it("blocks an addon button that leaves a room the wearer can't leave", () => {
        expect(leave()).not.toHaveBeenCalled();
        expect(notifyBypassAttempt).toHaveBeenCalledWith("force-leave button", player);
    });

    it.each(["ServerHandleLeashBeep", "WheelFortuneIsolationCell", "ChatSearchResponse", "ChatRoomSync", "ChatRoomSyncRoomProperties"])("lets BC leave through %s", (fn) => {
        let next: ReturnType<typeof vi.fn> | undefined;
        hooks.get(fn)!([], () => { next = leave(); });
        expect(next).toHaveBeenCalledOnce();
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
    });

    it("in strict mode, the maids can't be called", () => {
        const next = vi.fn(() => true);
        expect(hooks.get("DialogCanCallMaids")!([], next)).toBe(false);
        hooks.get("DialogCallMaids")!([], next);
        expect(next).not.toHaveBeenCalled();
    });

    it("without strict mode, calling the maids leaves the room", () => {
        modStorage.padlock.strict = false;
        try {
            expect(hooks.get("DialogCanCallMaids")!([], () => true)).toBe(true);
            let next: ReturnType<typeof vi.fn> | undefined;
            hooks.get("DialogCallMaids")!([], () => { next = leave(); });
            expect(next).toHaveBeenCalledOnce();
            expect(notifyBypassAttempt).not.toHaveBeenCalled();
        } finally {
            modStorage.padlock.strict = true;
        }
    });

    it("lets an owner rule send the wearer to a cell", () => {
        let next: ReturnType<typeof vi.fn> | undefined;
        hooks.get("ChatRoomMessage")!([{ Type: "Hidden", Content: "OwnerRuleTimerCell5" }], () => { next = leave(); });
        expect(next).toHaveBeenCalledOnce();
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
    });
});

describe("raw socket guard", () => {
    beforeEach(() => {
        wire.length = 0;
        vi.mocked(notifyBypassAttempt).mockClear();
    });

    const update = (property: object) => `42["ChatRoomCharacterItemUpdate",${JSON.stringify({ Target: 1, Group: "ItemArms", Name: "LeatherCuffs", Property: property })}]`;

    it("drops a packet sent straight to the WebSocket that takes the padlock off", () => {
        new FakeWebSocket().send(update({}));
        expect(wire).toEqual([]);
        expect(notifyBypassAttempt).toHaveBeenCalledWith("socket item packet bypass", player);
    });

    it("drops it with trailing spaces or as a binary event", () => {
        new FakeWebSocket().send(`${update({})} `);
        new FakeWebSocket().send(update({ LockedBy: "ExclusivePadlock" }).replace(/^42/, "451-"));
        expect(wire).toEqual([]);
    });

    it("lets an approved packet through once, unchanged", () => {
        const send = ([message, data]: any[]) => socket.emit(message, data);
        const stripped = () => ({ Target: 1, Group: "ItemArms", Name: "LeatherCuffs", Property: {} });
        const data = stripped();
        approveHooks[0]!(["ChatRoomCharacterItemUpdate", data], send);
        expect(wire).toHaveLength(1);
        socket.emit("ChatRoomCharacterItemUpdate", data);
        expect(wire).toHaveLength(1);
        const changed = { ...stripped(), Property: { LockedBy: "ExclusivePadlock" } };
        approveHooks[0]!(["ChatRoomCharacterItemUpdate", changed], ([message, sent]: any[]) => {
            sent.Property = {};
            return socket.emit(message, sent);
        });
        expect(wire).toHaveLength(1);
    });

    it("lets other packets through unchanged", () => {
        const kept = [update({ LockedBy: "ExclusivePadlock" }), '42["ChatRoomChat",{"Content":"hi"}]', "3", "not a packet"];
        for (const text of kept) new FakeWebSocket().send(text);
        expect(wire).toEqual(kept);
    });
});

describe("account update guard", () => {
    const cuffs = { Asset: { Name: "LeatherCuffs", Group: { Name: "ItemArms" } }, Property: { LockedBy: "ExclusivePadlock" } };
    const body = { Group: "BodyUpper", Name: "Normal" };
    const sent = () => JSON.parse(wire[0]!.slice(2))[1].Appearance as { Group: string }[];
    let worn: typeof cuffs | null;
    let inventoryGet: unknown;

    beforeAll(() => { inventoryGet = (globalThis as { InventoryGet?: unknown }).InventoryGet; });
    afterAll(() => Object.assign(globalThis, { InventoryGet: inventoryGet }));

    beforeEach(() => {
        wire.length = 0;
        vi.mocked(notifyBypassAttempt).mockClear();
        worn = cuffs;
        Object.assign(globalThis, {
            InventoryGet: (_c: unknown, group: string) => (group === "ItemArms" ? worn : null),
            ServerAppearanceBundle: (items: typeof cuffs[]) => items.map((item) => ({ Group: item.Asset.Group.Name, Name: item.Asset.Name, Property: item.Property }))
        });
        Object.assign(player, { get Appearance() { return worn ? [worn] : []; } });
    });

    it("puts a d-locked item back into an AccountUpdate sent straight to the socket", () => {
        socket.emit("AccountUpdate", { Appearance: [body] });
        expect(sent().map((entry) => entry.Group)).toEqual(["BodyUpper", "ItemArms"]);
        expect(notifyBypassAttempt).toHaveBeenCalledWith("account appearance bypass", player);
    });

    it("does the same when the update is written below emit, as BC Cleanse does", () => {
        socket.packet({ type: 2, data: ["AccountUpdate", { Appearance: [body] }] });
        expect(sent().map((entry) => entry.Group)).toEqual(["BodyUpper", "ItemArms"]);
        expect(notifyBypassAttempt).toHaveBeenCalledWith("account appearance bypass", player);
    });

    it("keeps the save when an update written below emit drops it", () => {
        save.value = "saved";
        socket.packet({ type: 2, data: ["AccountUpdate", { ExtensionSettings: { Other: "x" } }] });
        save.value = null;
        expect(JSON.parse(wire[0]!.slice(2))[1].ExtensionSettings).toEqual({ Other: "x", [SAVE_KEY]: "saved" });
    });

    describe("with a save the game held back until a newer one was made", () => {
        const key = `ExtensionSettings.${SAVE_KEY}`;
        const sentSave = (frame: string) => JSON.parse(frame.slice(2))[1][key];
        const queued = (value: string) => {
            const update: Record<string, unknown> = { [key]: value };
            save.value = value;
            approveHooks[0]!(["AccountUpdate", update], () => undefined);
            return update;
        };
        afterEach(() => { save.value = null; });

        it("sends the newer one without calling it cheating", () => {
            const [first, second] = [queued("first"), queued("second")];
            socket.emit("AccountUpdate", first);
            socket.emit("AccountUpdate", second);
            expect(wire.map(sentSave)).toEqual(["second", "second"]);
            expect(notifyBypassAttempt).not.toHaveBeenCalled();
        });

        it("does the same when it leaves again after a reconnection", () => {
            const update = queued("first");
            socket.emit("AccountUpdate", update);
            queued("second");
            socket.packet({ type: 2, data: ["AccountUpdate", update] });
            expect(sentSave(wire[1]!)).toBe("second");
            expect(notifyBypassAttempt).not.toHaveBeenCalled();
        });

        it("does the same for clothes sent before the padlock went on", () => {
            const update = { Appearance: [body] };
            approveHooks[0]!(["AccountUpdate", update], () => undefined);
            socket.emit("AccountUpdate", update);
            expect(sent().map((entry) => entry.Group)).toEqual(["BodyUpper", "ItemArms"]);
            expect(notifyBypassAttempt).not.toHaveBeenCalled();
        });

        it("still blocks one edited after the mod saw it", () => {
            const update = queued("first");
            update[key] = "edited";
            socket.emit("AccountUpdate", update);
            expect(sentSave(wire[0]!)).toBe("first");
            expect(notifyBypassAttempt).toHaveBeenCalledWith("save edit", player);
        });
    });

    it("leaves it when the item is already off, as after a safeword", () => {
        worn = null;
        socket.emit("AccountUpdate", { Appearance: [body] });
        expect(sent()).toEqual([body]);
        expect(notifyBypassAttempt).not.toHaveBeenCalled();
    });
});

describe("anti garble guard", () => {
    const send = () => {
        const next = vi.fn((args: any[]) => args[1]);
        const sent = hooks.get("ServerSend")!(["ChatRoomChat", {
            Type: "Chat",
            Content: "mmph",
            Dictionary: [{ Effects: ["gagHeavy"], Original: "help" }, { Tag: "ReplyId", ReplyId: "1" }]
        }], next);
        return sent.Dictionary;
    };

    it("drops the ungarbled text while the gag is d-locked", () => {
        senses.gag = 3;
        senses.gagFrom = "ItemMouth";
        expect(send()).toEqual([{ Effects: ["gagHeavy"] }, { Tag: "ReplyId", ReplyId: "1" }]);
    });

    it("leaves it when not gagged", () => {
        senses.gag = 0;
        expect(send()[0].Original).toBe("help");
    });

    it("leaves it when anti garble is allowed", () => {
        senses.gag = 3;
        senses.gagFrom = "ItemMouth";
        delete modStorage.padlock.antiGarbleOff;
        expect(send()[0].Original).toBe("help");
        modStorage.padlock.antiGarbleOff = true;
    });

    it("works outside strict mode", () => {
        senses.gag = 3;
        senses.gagFrom = "ItemMouth";
        modStorage.padlock.strict = false;
        expect(send()[0].Original).toBeUndefined();
        modStorage.padlock.strict = true;
    });

    it("leaves it when the gag is not d-locked", () => {
        senses.gag = 3;
        senses.gagFrom = "ItemMouth2";
        expect(send()[0].Original).toBe("help");
    });
});

describe("OOC while deaf", () => {
    const passedOn = (effects: string[], text = "hi (ooc)"): unknown[] => hooks.get("SpeechTransformProcess")!([{}, text, effects, false], (args) => args);
    const ignoresOoc = (effects: string[]) => passedOn(effects)[3];

    it("garbles OOC too when turned on under d-locked headphones", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        modStorage.padlock.deafOocOff = true;
        expect(ignoresOoc(["deafen"])).toBe(true);
        expect(ignoresOoc(["gagGarble"])).toBe(false);
    });

    it("muffles OOC letters BC can't garble, and nothing outside the brackets", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        modStorage.padlock.deafOocOff = true;
        const muffled = (text: string) => passedOn(["deafen"], text)[1];
        expect(muffled("(测试测试)")).toBe("(mmmm)");
        expect(muffled("（测试测试） (ok)")).toBe("（mmmm） (ok)");
        expect(muffled("你好 (測試 ok, привет) 再见")).toBe("你好 (mm ok, привет) 再见");
        expect(muffled("(こんにちは 안녕")).toBe("(mmmmm mm");
        expect(passedOn(["gagGarble"], "(测试)")[1]).toBe("(测试)");
        delete modStorage.padlock.deafOocOff;
        expect(muffled("(测试)")).toBe("(测试)");
    });

    it("runs first, before MPA strips deafen from the effects", () => {
        expect(priorities.get("SpeechTransformProcess")).toBe(0);
    });

    it("leaves OOC readable when off, when anti deafen is allowed, or when hearing", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        delete modStorage.padlock.deafOocOff;
        expect(ignoresOoc(["deafen"])).toBe(false);
        modStorage.padlock.deafOocOff = true;
        delete modStorage.padlock.antiDeafOff;
        expect(ignoresOoc(["deafen"])).toBe(false);
        modStorage.padlock.antiDeafOff = true;
        senses.deaf = 0;
        expect(ignoresOoc(["deafen"])).toBe(false);
        delete modStorage.padlock.deafOocOff;
    });
});

describe("anti deafen guard", () => {
    const shown = (type: string) => {
        const metadata = { OriginalMsg: "hello" };
        const handler = messageHandlers.find((h) => h.Priority === 450)!;
        handler.Callback({ Type: type }, {}, "h-llo", metadata);
        return metadata.OriginalMsg;
    };

    it("hides the original text while d-locked headphones deafen", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        expect(shown("Chat")).toBeUndefined();
    });

    it("keeps it when the deafening item is not d-locked", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemHood";
        expect(shown("Chat")).toBe("hello");
        senses.deafFrom = "ItemEars";
    });

    it("keeps it when anti deafen is allowed", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        delete modStorage.padlock.antiDeafOff;
        expect(shown("Chat")).toBe("hello");
        modStorage.padlock.antiDeafOff = true;
    });

    it("keeps it when hearing", () => {
        senses.deaf = 0;
        expect(shown("Chat")).toBe("hello");
    });

    it("keeps it on emotes", () => {
        senses.deaf = 2;
        expect(shown("Emote")).toBe("hello");
    });

    it("greys out BC's ungarbled messages box while d-locked headphones deafen", () => {
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        expect(ungarbledBox.check()).toBe(false);
        expect(ungarbledBox.disabled(false)).toBe(true);
        senses.deaf = 0;
        expect(ungarbledBox.check()).toBe(true);
        expect(ungarbledBox.disabled(false)).toBe(false);
    });

    it("keeps the box greyed after WCE replaces its rule", () => {
        ungarbledBox.disabled = () => false;
        senses.deaf = 2;
        senses.deafFrom = "ItemEars";
        expect(ungarbledBox.disabled(false)).toBe(true);
        senses.deaf = 0;
        expect(ungarbledBox.disabled(false)).toBe(false);
    });
});
