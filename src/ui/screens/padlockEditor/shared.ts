import type { CombinationType } from "@/core/combination";
import type { PadlockConfig, PadlockProfile } from "@/core/types";
import type { ConfigField } from "@/core/configChanges";
import { t } from "@/i18n";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "@/sdk/ui/layout";
import { el } from "@/sdk/ui/dom";
import { PAPER_COLOR } from "@/sdk/ui/styles";
import { zoneClassNames, type ZoneStatus } from "@/ui/components/syncSelection";

export type Group = AssetGroupItemName;
export type ZonedGroup = AssetGroup & { Name: Group; Zone: [number, number, number, number][] };

export type PadlockEditorArgs =
    | { mode: "inspect"; group: AssetItemGroup; target: Character }
    | { mode: "profile"; profile: PadlockProfile };

export type EditableSettings = PadlockConfig & { owner: number };

export const tx = (key: string, params?: Record<string, string | number>) => t(`settings.padlock_editor.${key}`, params);
export const combinationTypeLabel = (type: CombinationType) => (type === "password" ? tx("password_placeholder") : tx("pin_placeholder"));

export function penaltyLabel(minutes: number): string {
    if (minutes <= 0) return tx("penalty_off");
    if (minutes % 1440 === 0) return tx("penalty_days", { count: minutes / 1440 });
    if (minutes % 60 === 0) return tx("penalty_hours", { count: minutes / 60 });
    return tx("penalty_minutes", { count: minutes });
}

export interface CanvasRect { x: number; y: number; width: number; height: number }

const PAGE_CORNER = 8.6;

export const DEFAULT_STAGE: CanvasRect = { x: 1430, y: 140, width: 510, height: 830 };

export function canvasRectOf(element: HTMLElement): CanvasRect | null {
    const canvas = typeof MainCanvas !== "undefined" ? MainCanvas?.canvas?.getBoundingClientRect() : undefined;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    const sx = CANVAS_WIDTH / canvas.width;
    const sy = CANVAS_HEIGHT / canvas.height;
    return { x: (box.left - canvas.left) * sx, y: (box.top - canvas.top) * sy, width: box.width * sx, height: box.height * sy };
}

export function paintPaper(rect: CanvasRect): void {
    MainCanvas.fillStyle = PAPER_COLOR;
    MainCanvas.beginPath();
    MainCanvas.roundRect(rect.x, rect.y, rect.width, rect.height, [0, PAGE_CORNER, PAGE_CORNER, 0]);
    MainCanvas.fill();
}

export function previewIn(stage: CanvasRect): { x: number; y: number; zoom: number } {
    const zoom = Math.min(0.8, (stage.height - 20) / 1000, (stage.width - 10) / 500);
    return { x: stage.x + (stage.width - 500 * zoom) / 2, y: stage.y + 10, zoom };
}
export const CURRENT_SOURCE = "";


export function appendLegend(legend: HTMLElement): void {
    const items: [string, string[]][] = [
        [tx("legend_available"), zoneClassNames("available", false, false)],
        [tx("legend_selected"), zoneClassNames("available", true, false)],
        [tx("legend_synced"), zoneClassNames("synced", false, false)],
        [tx("legend_limited"), zoneClassNames("limited", false, false)]
    ];
    for (const [label, classes] of items) {
        const item = el("span", "up-legend__item");
        item.append(el("span", [...classes, "up-legend__swatch"].join(" ")), document.createTextNode(label));
        legend.append(item);
    }
}

export function pagerButton(label: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
    const button = el("button", "up-button up-button--ghost", label);
    button.type = "button";
    button.disabled = disabled;
    button.addEventListener("click", () => {
        if (!button.disabled) onClick();
    });
    return button;
}

export function bindZone(node: HTMLElement, onClick: () => void, onHover: (on: boolean) => void): void {
    node.addEventListener("click", onClick);
    node.addEventListener("mouseenter", () => onHover(true));
    node.addEventListener("mouseleave", () => onHover(false));
}

export function chip(text: string, tone?: "info" | "danger" | "accent"): HTMLElement {
    return el("span", `up-chip${tone ? ` up-chip--${tone}` : ""}`, text);
}

export const FIELD_LABELS: Record<ConfigField, string> = {
    timer: "unlock_time",
    combination: "combination",
    keyholders: "tabs.key_holders",
    base_lock: "base_lock",
    sole_key: "sole_key_title",
    note: "tabs.note",
    protection: "tabs.advanced",
    wearer: "opaque_title",
    penalty: "penalty_title"
};

export function zoneStatusLabel(status: ZoneStatus): [string, "info" | "danger" | undefined] {
    if (status === "synced") return [tx("zone_synced"), "info"];
    if (status === "limited") return [tx("zone_limited"), "danger"];
    return [tx("zone_available"), undefined];
}
