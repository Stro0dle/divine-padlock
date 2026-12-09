/**
 * Small badge drawn next to every Divine Lockpadlock user in chat rooms (toggleable in settings).
 * The icon (with its drop shadow) is rendered once into a canvas, so drawing costs one
 * `drawImage` per frame.
 */
import { MOD_NAME, MOD_VERSION } from "@/config";
import { modStorage, storageOf } from "@/storage";
import { hookOptional, HookPriority } from "@/utils/hooks";
import { PADLOCK_IMAGE } from "./asset";
import { logger } from "@/sdk/log";

const BADGE_SIZE = 64;
const BADGE_PADDING = 6;

let badge: HTMLCanvasElement | HTMLImageElement | null = null;
let badgeLoading = false;

function renderBadge(image: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
    const draw = BADGE_SIZE - BADGE_PADDING * 2;
    const result = document.createElement("canvas");
    result.width = result.height = BADGE_SIZE;
    const ctx = result.getContext("2d");
    if (!ctx) return image;
    ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.drawImage(image, BADGE_PADDING, BADGE_PADDING, draw, draw);
    return result;
}

function getBadge(): HTMLCanvasElement | HTMLImageElement | null {
    if (badge || badgeLoading) return badge;
    badgeLoading = true;
    const image = new Image();
    image.onload = () => {
        try {
            badge = renderBadge(image);
        } catch (error) {
            logger.warn("Failed to render the room badge, using the plain icon:", error);
            badge = image;
        }
    };
    image.onerror = () => {
        badgeLoading = false;
    };
    image.src = PADLOCK_IMAGE;
    return null;
}

function drawTooltip(label: string, iconX: number, iconY: number, iconSize: number, zoom: number): void {
    const fontSize = Math.max(13, Math.round(18 * zoom));
    MainCanvas.save();
    MainCanvas.font = `${fontSize}px ${CommonGetFontName()}`;
    const width = MainCanvas.measureText(label).width + 20;
    const height = fontSize + 10;
    const x = Math.max(8, Math.min(2000 - width - 8, iconX + iconSize / 2 - width / 2));
    const y = Math.max(8, iconY - height - 6);
    MainCanvas.fillStyle = "rgba(28, 22, 14, 0.9)";
    MainCanvas.strokeStyle = "rgba(212, 166, 74, 0.9)";
    MainCanvas.lineWidth = 1.5;
    MainCanvas.beginPath();
    MainCanvas.roundRect(x, y, width, height, 6);
    MainCanvas.fill();
    MainCanvas.stroke();
    MainCanvas.fillStyle = "#f3dca6";
    MainCanvas.textAlign = "center";
    MainCanvas.textBaseline = "middle";
    MainCanvas.fillText(label, x + width / 2, y + height / 2 + 1);
    MainCanvas.restore();
}

function drawBadge(C: Character, charX: number, charY: number, zoom: number): void {
    if (modStorage.misc.showRoomIndicator === false || ChatRoomHideIconState !== 0) return;
    const data = storageOf(C);
    if (!data) return;
    const image = getBadge();
    if (!image) return;

    const size = 40 * zoom;
    const x = charX + 114 * zoom;
    const y = charY + 66 * zoom;
    const hovered = MouseIn(x, y, size, size);
    MainCanvas.save();
    MainCanvas.globalAlpha = hovered ? 1 : 0.84;
    MainCanvas.drawImage(image, x, y, size, size);
    MainCanvas.restore();
    if (hovered) drawTooltip(`${MOD_NAME} • ${C.IsPlayer() ? MOD_VERSION : data.version || "?"}`, x, y, size, zoom);
}

export function registerRoomBadge(): void {
    const onOverlay = (args: unknown[], next: (args: unknown[]) => unknown) => {
        const result = next(args);
        const [C, x, y, zoom] = args as [Character, number, number, number];
        if (C && typeof C.IsPlayer === "function" && typeof x === "number" && typeof y === "number" && typeof zoom === "number") {
            drawBadge(C, x, y, zoom);
        }
        return result;
    };
    // R134 draws per-character overlays here; older versions only had the status icons function.
    if (!hookOptional("ChatRoomCharacterViewDrawOverlay", HookPriority.OBSERVE, onOverlay)) {
        hookOptional("ChatRoomDrawCharacterStatusIcons", HookPriority.OBSERVE, onOverlay);
    }
}
