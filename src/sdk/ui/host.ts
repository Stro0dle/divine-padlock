import { logger } from "@/sdk/log";
import type { Screen } from "./screen";

let current: Screen | null = null;

export function currentScreen(): Screen | null {
    return current;
}

// BC can leave a screen without calling our Unload.
const ORPHAN_MS = 4000;
const ORPHAN_FRAMES = 30;
let lastRun = 0;
let framesSinceRun = 0;
let watching = false;

function watchHost(): void {
    lastRun = performance.now();
    framesSinceRun = 0;
    if (watching) return;
    watching = true;
    const tick = () => {
        if (!current) {
            watching = false;
            return;
        }
        if (++framesSinceRun > ORPHAN_FRAMES && performance.now() - lastRun > ORPHAN_MS) {
            watching = false;
            logger.warn("Screen left without unload, closing it");
            switchTo(null);
            return;
        }
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

export function switchTo(next: Screen | null): void {
    const previous = current;
    current = next;
    if (next) watchHost();
    if (previous) {
        try {
            previous.unload();
        } catch (error) {
            logger.error("Failed to unload screen", previous, error);
        }
    }
    if (next) {
        try {
            next.load();
        } catch (error) {
            logger.error("Failed to load screen", next, error);
        }
    }
}

export function openScreen(screen: Screen | null): void {
    if (screen) screen.returnTo = current;
    switchTo(screen);
}

export function closeScreens(): void {
    switchTo(null);
}

export function showRoomBehind(screenName: string): void {
    Object.defineProperty(window, `${screenName}Background`, { configurable: true, get: () => ChatRoomData?.Background ?? "Sheet" });
}

export function noteRun(screen: Screen): void {
    if (screen !== current) return;
    lastRun = performance.now();
    framesSinceRun = 0;
}
