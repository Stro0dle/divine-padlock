import { MOD_NAME } from "@/config";
import { t } from "@/i18n";
import { callOriginal } from "@/sdk/mod";
import { modStorage } from "@/storage";
import { toasts } from "@/sdk/ui/toasts";
import { hook, hookOptional, HookPriority } from "@/sdk/hooks";
import { hasProtectedPadlock, isGroupProtected } from "./protection";
import { removalBlockedWhileBound } from "./senseGuards";

type BcxRule = "speech_restrict_beep_send" | "speech_restrict_beep_receive" | "alt_hide_friends";
interface BcxApi { getRuleState(rule: string): { isEnforced?: boolean } | null | undefined }

const IM_MARKER = "\uf124";
const IM_ROOT = "bce-instant-messenger";
const IM_INPUT = "bce-message-input";

let bcxApi: BcxApi | null = null;

function bcxEnforced(rule: BcxRule): boolean {
    try {
        bcxApi ??= (globalThis as { bcx?: { getModApi?: (name: string) => BcxApi } }).bcx?.getModApi?.(MOD_NAME) ?? null;
        return bcxApi?.getRuleState(rule)?.isEnforced === true;
    } catch {
        return false;
    }
}

function blocked(): boolean {
    return modStorage.padlock.strict === true && hasProtectedPadlock(Player);
}

function strictKeeps(item: Item | null, target: Character | null): boolean {
    return modStorage.padlock.strict === true && isGroupProtected(item?.Asset.Group.Name, target);
}

const struggleBlocked = () => strictKeeps(StruggleProgressPrevItem, Player) || (!!StruggleProgressPrevItem && removalBlockedWhileBound());

function imSendBlocked(): boolean {
    return bcxEnforced("speech_restrict_beep_send") && blocked();
}

function imViewBlocked(): boolean {
    return blocked() && (bcxEnforced("speech_restrict_beep_receive") || (bcxEnforced("alt_hide_friends") && Player.GetBlindLevel() >= 3));
}

function fromPlayerInput(): boolean {
    return (globalThis as { event?: Event }).event?.isTrusted === true;
}

function registerStruggleGuards(): void {
    hookOptional("StruggleLockPickDraw", HookPriority.TOP, (args, next) =>
        struggleBlocked() ? callOriginal("StruggleLockPickDraw", args as [Character]) : next(args));

    hookOptional("StruggleFlexibilityCheck", HookPriority.TOP, (args, next) =>
        struggleBlocked() ? callOriginal("StruggleFlexibilityCheck", []) : next(args));

    for (const fn of ["StruggleStrengthProcess", "StruggleDexterityProcess"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) =>
            struggleBlocked() && !fromPlayerInput() ? undefined : next(args));
    }
}

function registerLayeringGuard(): void {
    hookOptional("Layering.Load", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if (!Layering.Readonly || !strictKeeps(Layering.Item, Layering.Character)) return next(args);
        const restore = () => {
            Layering.Readonly = true;
        };
        const result = next(args);
        restore();
        return result instanceof Promise ? result.finally(restore) : result;
    });
}

function registerMessengerGuards(): void {
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.shiftKey || (event.target as Element | null)?.id !== IM_INPUT || !imSendBlocked()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        toasts.error({ title: MOD_NAME, message: t("anti_cheat.beep_blocked") });
    }, { capture: true });

    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, { BeepType?: string; Message?: unknown } | undefined];
        if (command === "AccountBeep" && !data?.BeepType && typeof data?.Message === "string" &&
            data.Message.includes(IM_MARKER) && imSendBlocked()) return;
        return next(args);
    });

    let checkedAt = -Infinity;
    let hidden = false;
    hook("DrawProcess", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        const root = document.getElementById(IM_ROOT);
        if (!root) return result;
        const now = performance.now();
        if (now - checkedAt > 250) {
            checkedAt = now;
            hidden = imViewBlocked();
        }
        if (hidden) root.classList.add("bce-hidden");
        return result;
    });
}

export function registerWceGuards(): void {
    registerStruggleGuards();
    registerLayeringGuard();
    registerMessengerGuards();
}
