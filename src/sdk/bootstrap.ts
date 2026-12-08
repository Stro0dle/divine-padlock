/**
 * Mod start-up: registration, keyboard routing for SDK screens, and the "ready" callback once
 * the player is logged in (works whether the mod is injected before or after login).
 */
import { waitFor } from "./async";
import { logger, setLogPrefix } from "./log";
import { startMessaging } from "./messaging";
import { hook, HookPriority, registerMod, type ModInfo } from "./mod";
import { closeModal, isModalOpen } from "./ui/modal";
import { currentScreen } from "./ui/screen";
import { ensureStyles } from "./ui/styles";

export interface BootstrapOptions extends ModInfo {
    fontFamily?: string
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
            // Keys typed in the modal never reach here; stray ones must not drive BC.
            if (CommonKey.IsPressed(event, "Escape")) closeModal();
            return;
        }
        const screen = currentScreen();
        if (!screen) return next(args);
        if (CommonKey.IsPressed(event, "Escape")) {
            if (isOwnField(event.target)) (event.target as HTMLElement).blur();
            else screen.exit();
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
        // Older / unusual hosts: fall back to polling.
    }
    await waitFor(() => typeof Player?.MemberNumber === "number" && !!Player.ExtensionSettings);
}

export function bootstrap(options: BootstrapOptions): void {
    const { fontFamily, onReady, ...info } = options;
    setLogPrefix(info.name);
    registerMod(info);
    routeKeyboard();
    startMessaging();

    void whenLoggedIn().then(async () => {
        ensureStyles(fontFamily);
        try {
            await onReady();
        } catch (error) {
            logger.error("Start-up failed:", error);
        }
    });
}
