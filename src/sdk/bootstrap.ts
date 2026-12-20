import { waitFor } from "./async";
import { logger, runStep, setLogPrefix } from "./log";
import { startMessaging } from "./messaging";
import { hook, HookPriority, registerMod, type ModInfo } from "./mod";
import { closeModal, isModalOpen } from "./ui/modal";
import { currentScreen } from "./ui/host";
import { ensureStyles } from "./ui/styles";

export interface BootstrapOptions extends ModInfo {
    onReady: () => void | Promise<void>
}

function isOwnField(target: EventTarget | null): boolean {
    return target instanceof HTMLElement &&
        target.closest(".up-el") !== null &&
        (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement);
}

function routeKeyboard(): void {
    hook("GameKeyDown", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const event = args[0];
        if (isModalOpen()) {
            if (CommonKey.IsPressed(event, "Escape")) closeModal();
            return;
        }
        const screen = currentScreen();
        if (!screen) return next(args);
        if (CommonKey.IsPressed(event, "Escape")) {
            if (isOwnField(event.target)) (event.target as HTMLElement).blur();
            else screen.close();
            return;
        }
        // Typing in our fields must not trigger BC shortcuts.
        if (isOwnField(event.target)) return;
        return next(args);
    });
}

async function whenLoggedIn(): Promise<void> {
    try {
        await ServerIsLoggedInAsync();
    } catch {
    }
    await waitFor(() => typeof Player?.MemberNumber === "number" && !!Player.ExtensionSettings);
}

export function bootstrap(options: BootstrapOptions): void {
    const { onReady, ...info } = options;
    setLogPrefix(info.name);
    if (!registerMod(info)) {
        logger.warn("Already loaded, this copy is skipped");
        return;
    }
    runStep(routeKeyboard);
    runStep(startMessaging);

    void whenLoggedIn().then(async () => {
        runStep(function styles() { ensureStyles(); });
        try {
            await onReady();
        } catch (error) {
            logger.error("Start-up failed:", error);
        }
    });
}
