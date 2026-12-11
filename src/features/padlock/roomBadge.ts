/** Room badge, pre-rendered with its shadow so each frame costs one `drawImage`. */
import { MOD_NAME, MOD_VERSION } from "@/config";
import { modStorage, storageOf } from "@/storage";
import { hookOptional, HookPriority } from "@/utils/hooks";
import { PADLOCK_IMAGE } from "./asset";
import { logger } from "@/sdk/log";

const BADGE_SIZE = 64;
const BADGE_PADDING = 6;

let badge: HTMLCanvasElement | HTMLImageElement | null = null;
let badgeLoading = false;

/** Drawn once the whole room is, so other mods' overlays can't cover it. */
let pendingTooltip: (() => void) | null = null;
/** Without the room hook, drawn right away. */
let tooltipDeferred = false;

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

/** The mod's parchment and gold. */
const TOOLTIP = {
    fill: "#e8ddc5",
    border: "#bfa267",
    gold: "rgba(179, 138, 53, 0.75)",
    title: "#5e420b",
    version: "rgba(15, 11, 6, 0.62)",
    displayFont: `"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`
};

/** A rounded box with a small arrow on its bottom edge (`down`) or top edge, at `tipX`. */
function bubblePath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, tipX: number, arrow: number, down: boolean): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    if (!down) {
        ctx.lineTo(tipX - arrow, y);
        ctx.lineTo(tipX, y - arrow);
        ctx.lineTo(tipX + arrow, y);
    }
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    if (down) {
        ctx.lineTo(tipX + arrow, y + h);
        ctx.lineTo(tipX, y + h + arrow);
        ctx.lineTo(tipX - arrow, y + h);
    }
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
}

/** Above the badge, or below it when there is no room. */
function drawTooltip(name: string, version: string, iconX: number, iconY: number, iconSize: number, zoom: number): void {
    const ctx = MainCanvas;
    const k = Math.max(0.8, zoom);
    const titleFont = `600 ${Math.round(19 * k)}px ${TOOLTIP.displayFont}`;
    const versionFont = `${Math.round(14 * k)}px ${CommonGetFontName()}`;
    const padX = 14 * k;
    const gap = 10 * k;
    const height = 34 * k;
    const arrow = 7 * k;
    const radius = 8 * k;

    ctx.save();
    ctx.font = titleFont;
    const titleWidth = ctx.measureText(name).width;
    ctx.font = versionFont;
    const versionWidth = ctx.measureText(version).width;
    const width = padX * 2 + titleWidth + gap * 2 + versionWidth;

    const centerX = iconX + iconSize / 2;
    const x = Math.max(8, Math.min(2000 - width - 8, centerX - width / 2));
    const down = iconY - height - arrow - 4 >= 8;
    const y = down ? iconY - height - arrow - 4 : iconY + iconSize + arrow + 4;
    const tipX = Math.max(x + radius + arrow, Math.min(x + width - radius - arrow, centerX));

    bubblePath(ctx, x, y, width, height, radius, tipX, arrow, down);
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 14 * k;
    ctx.shadowOffsetY = 4 * k;
    ctx.fillStyle = TOOLTIP.fill;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 1;
    ctx.strokeStyle = TOOLTIP.border;
    ctx.stroke();

    const separatorX = x + padX + titleWidth + gap;
    ctx.strokeStyle = TOOLTIP.gold;
    ctx.beginPath();
    ctx.moveTo(separatorX, y + height * 0.28);
    ctx.lineTo(separatorX, y + height * 0.72);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = titleFont;
    ctx.fillStyle = TOOLTIP.title;
    ctx.fillText(name, x + padX, y + height / 2 + k);
    ctx.font = versionFont;
    ctx.fillStyle = TOOLTIP.version;
    ctx.fillText(version, separatorX + gap, y + height / 2 + k);
    ctx.restore();
}

function drawPendingTooltip(): void {
    const draw = pendingTooltip;
    pendingTooltip = null;
    draw?.();
}

function drawBadge(C: Character, charX: number, charY: number, zoom: number): void {
    if (modStorage.misc.showRoomIndicator === false || ChatRoomHideIconState !== 0) return;
    const data = storageOf(C);
    if (!data) return;
    const image = getBadge();
    if (!image) return;

    const size = 40 * zoom;
    const x = charX + 144 * zoom;
    const y = charY + 40 * zoom;
    const hovered = MouseIn(x, y, size, size);
    MainCanvas.save();
    MainCanvas.globalAlpha = hovered ? 1 : 0.84;
    MainCanvas.drawImage(image, x, y, size, size);
    MainCanvas.restore();
    if (hovered) {
        const version = C.IsPlayer() ? MOD_VERSION : data.version || "?";
        pendingTooltip = () => drawTooltip(MOD_NAME, version, x, y, size, zoom);
        if (!tooltipDeferred) drawPendingTooltip();
    }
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
    // Outermost hook: what it draws after `next` comes after every other mod's drawing.
    tooltipDeferred = hookOptional("ChatRoomRun", HookPriority.TOP, (args, next) => {
        pendingTooltip = null;
        const result = next(args);
        drawPendingTooltip();
        return result;
    });
}
