import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Hook = (args: any[], next: (args: any[]) => any) => any;
const hooks = new Map<string, Hook>();

vi.mock("@/sdk/hooks", () => ({
    HookPriority: { OBSERVE: 0, OVERRIDE_BEHAVIOR: 10, TOP: 100 },
    hook: (name: string, _priority: number, callback: Hook) => hooks.set(name, callback),
    hookOptional: (name: string, _priority: number, callback: Hook) => {
        hooks.set(name, callback);
        return true;
    }
}));
vi.mock("@/config", () => ({ MOD_NAME: "Divine Padlock" }));
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/mod", () => ({ callOriginal: vi.fn(() => "original") }));
vi.mock("@/sdk/ui/toasts", () => ({ toasts: { error: vi.fn() } }));
const state = { locked: true };
vi.mock("@/features/padlock/antiCheat/protection", () => ({
    hasProtectedPadlock: () => state.locked,
    isGroupProtected: (group: string) => state.locked && group === "ItemArms"
}));
const bound = { keeps: false };
vi.mock("@/features/padlock/antiCheat/senseGuards", () => ({ removalBlockedWhileBound: () => bound.keeps }));
const padlock = { strict: true };
vi.mock("@/storage", () => ({ modStorage: { padlock } }));

const { registerWceGuards } = await import("@/features/padlock/antiCheat/wce");
const { callOriginal } = await import("@/sdk/mod");

const rules: Record<string, boolean> = {};
const im = { classList: { add: vi.fn() } };
let keydown: (event: any) => void = () => undefined;
const dlocked = { Asset: { Group: { Name: "ItemArms" } } };
const layering = { Readonly: true, Item: dlocked, Character: {} };

beforeAll(() => {
    Object.assign(globalThis, {
        Player: { GetBlindLevel: () => 0 },
        Layering: layering,
        bcx: { getModApi: () => ({ getRuleState: (rule: string) => ({ isEnforced: !!rules[rule] }) }) },
        document: {
            addEventListener: (_type: string, fn: (event: any) => void) => {
                keydown = fn;
            },
            getElementById: (id: string) => (id === "bce-instant-messenger" ? im : null)
        }
    });
    registerWceGuards();
});

beforeEach(() => {
    state.locked = true;
    padlock.strict = true;
    Object.assign(globalThis, { StruggleProgressPrevItem: dlocked });
    for (const key of Object.keys(rules)) delete rules[key];
    vi.mocked(callOriginal).mockClear();
    im.classList.add.mockClear();
    delete (globalThis as { event?: unknown }).event;
});

describe("cheats while d-locked", () => {
    it("hides the lockpick order", () => {
        const next = vi.fn();
        expect(hooks.get("StruggleLockPickDraw")!([{}], next)).toBe("original");
        expect(next).not.toHaveBeenCalled();
    });

    it("leaves lockpicking alone outside strict mode", () => {
        padlock.strict = false;
        const next = vi.fn();
        hooks.get("StruggleLockPickDraw")!([{}], next);
        expect(next).toHaveBeenCalledOnce();
    });

    it("leaves lockpicking alone without a d-lock", () => {
        state.locked = false;
        const next = vi.fn();
        hooks.get("StruggleLockPickDraw")!([{}], next);
        expect(next).toHaveBeenCalledOnce();
        expect(callOriginal).not.toHaveBeenCalled();
    });

    it("stops auto struggle but keeps real key presses", () => {
        const next = vi.fn();
        hooks.get("StruggleStrengthProcess")!([false], next);
        expect(next).not.toHaveBeenCalled();
        (globalThis as { event?: unknown }).event = { isTrusted: true };
        hooks.get("StruggleStrengthProcess")!([false], next);
        expect(next).toHaveBeenCalledOnce();
        expect(hooks.get("StruggleFlexibilityCheck")!([], vi.fn())).toBe("original");
    });

    it("lets WCE auto struggle out of other restraints", () => {
        Object.assign(globalThis, { StruggleProgressPrevItem: { Asset: { Group: { Name: "ItemLegs" } } } });
        const next = vi.fn();
        hooks.get("StruggleStrengthProcess")!([false], next);
        hooks.get("StruggleLockPickDraw")!([{}], next);
        expect(next).toHaveBeenCalledTimes(2);
    });

    it("stops auto struggle on other restraints when removing them is blocked", () => {
        Object.assign(globalThis, { StruggleProgressPrevItem: { Asset: { Group: { Name: "ItemLegs" } } } });
        padlock.strict = false;
        bound.keeps = true;
        const next = vi.fn();
        hooks.get("StruggleStrengthProcess")!([false], next);
        expect(next).not.toHaveBeenCalled();
        (globalThis as { event?: unknown }).event = { isTrusted: true };
        hooks.get("StruggleStrengthProcess")!([false], next);
        expect(next).toHaveBeenCalledOnce();
        bound.keeps = false;
    });

    it("lets WCE layer other items", () => {
        layering.Readonly = true;
        layering.Item = { Asset: { Group: { Name: "ItemLegs" } } };
        hooks.get("Layering.Load")!([], () => {
            layering.Readonly = false;
        });
        expect(layering.Readonly).toBe(false);
        layering.Item = dlocked;
    });

    it("keeps layering read-only on the d-locked item", () => {
        layering.Readonly = true;
        hooks.get("Layering.Load")!([], () => {
            layering.Readonly = false;
        });
        expect(layering.Readonly).toBe(true);
    });
});

describe("IMs and BCX beep rules", () => {
    const beep = (message: string) => {
        const next = vi.fn();
        hooks.get("ServerSend")!(["AccountBeep", { BeepType: "", MemberNumber: 2, Message: message }], next);
        return next;
    };
    const enter = () => {
        const event = { key: "Enter", shiftKey: false, target: { id: "bce-message-input" }, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
        keydown(event);
        return event;
    };

    it("blocks IM beeps while BCX forbids sending", () => {
        rules.speech_restrict_beep_send = true;
        expect(beep("hi\n\n{}")).not.toHaveBeenCalled();
        expect(enter().preventDefault).toHaveBeenCalled();
    });

    it("lets them through once the rule is gone", () => {
        expect(beep("hi\n\n{}")).toHaveBeenCalledOnce();
        expect(enter().preventDefault).not.toHaveBeenCalled();
    });

    it("lets them through without a d-lock", () => {
        rules.speech_restrict_beep_send = true;
        state.locked = false;
        expect(beep("hi\n\n{}")).toHaveBeenCalledOnce();
    });

    it("keeps normal beeps", () => {
        rules.speech_restrict_beep_send = true;
        expect(beep("hi")).toHaveBeenCalledOnce();
    });

    it("hides the messenger while BCX forbids receiving", () => {
        rules.speech_restrict_beep_receive = true;
        hooks.get("DrawProcess")!([], vi.fn());
        expect(im.classList.add).toHaveBeenCalledWith("bce-hidden");
    });

    it("leaves the messenger without the rule", () => {
        const now = performance.now();
        vi.spyOn(performance, "now").mockReturnValue(now + 1_000);
        hooks.get("DrawProcess")!([], vi.fn());
        expect(im.classList.add).not.toHaveBeenCalled();
        vi.restoreAllMocks();
    });
});
