import { modStorage } from "@/storage";
import { createScopeFlag, hook, HookPriority } from "@/utils/hooks";
import { hasProtectedPadlock } from "./antiCheat";

type Zone = [number, number, number, number];

const BUTTONS: readonly { zone: Zone; label: (label: string) => boolean }[] = [
    { zone: [120, 200, 400, 90], label: (label) => label === "Manage BCX modules" },
    { zone: [1490, 800, 300, 90], label: (label) => label === "Clear all BCX data" },
    { zone: [300, 720, 200, 80], label: (label) => label.startsWith("Confirm") },
    { zone: [300, 800, 200, 80], label: (label) => label === "Confirm" }
];
const CHECKBOXES = ["Show BCX icons above characters in chatroom", "Show your BCX Supporter Heart to all BCX users"];

const drawing = createScopeFlag();
let blocked = false;
let checkedAt = 0;
let frame: Zone[] = [];
let zones: Zone[] = [];

export function bcxBlocked(): boolean {
    return modStorage.padlock.bcxOff === true && hasProtectedPadlock(Player);
}

const same = (args: readonly unknown[], zone: Zone) => zone.every((value, index) => args[index] === value);

export function registerBcxBlock(): void {
    hook("InformationSheetRun", HookPriority.TOP, (args, next) => {
        const now = performance.now();
        if (now - checkedAt > 250) {
            checkedAt = now;
            blocked = InformationSheetSelection?.IsPlayer() === true && bcxBlocked();
        }
        if (!blocked) {
            zones = [];
            return next(args);
        }
        frame = [];
        const result = drawing.run(() => next(args));
        zones = frame;
        return result;
    });

    hook("DrawButton", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if (!drawing.active) return next(args);
        const [left, top, width, height, label, , image, hover, , tooltip] = args;
        const button = BUTTONS.find((entry) => same(args, entry.zone) && entry.label(label));
        if (!button) return next(args);
        frame.push(button.zone);
        return next([left, top, width, height, label, "#ddd", image, hover, true, tooltip]);
    });

    hook("DrawCheckbox", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [left, top, width, height, text, checked, , color, image] = args;
        if (!drawing.active || !CHECKBOXES.includes(text)) return next(args);
        frame.push([left, top, width, height]);
        return next([left, top, width, height, text, checked, true, color, image]);
    });

    hook("InformationSheetClick", HookPriority.TOP, (args, next) => {
        if (blocked && zones.some((zone) => MouseIn(...zone))) return;
        return next(args);
    });
}
