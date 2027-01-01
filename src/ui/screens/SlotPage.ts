import { isUltimatePadlock } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { itemDisplayName } from "@/sdk/characters";
import { zoneClassNames } from "@/ui/components/syncSelection";
import { StageScreen, type ZoneControls } from "./StageScreen";
import type { Group, ZonedGroup } from "./padlockEditor/shared";

interface SlotPicker {
    target: Character
    groups: readonly Group[]
    note: string | undefined
    locked: () => boolean
    save: (groups: Group[]) => void
}

const isZoned = (group: AssetGroup): group is ZonedGroup => Array.isArray(group.Zone) && group.IsItem();

export abstract class SlotPage extends StageScreen {
    // Kept when the page reloads, so a choice not saved yet isn't lost.
    private draft: Set<Group> | null = null;

    protected loadSlots(page: HTMLElement, picker: SlotPicker): HTMLElement {
        const { target, groups, note, locked } = picker;
        const selected = new Set(this.draft ?? groups);
        const zones = new Map<Group, ZoneControls>();
        const change = (pick: () => void) => {
            if (locked()) return;
            pick();
            this.draft = selected;
            this.renderZones(zones, selected, locked());
        };
        const unchanged = () => selected.size === groups.length && groups.every((group) => selected.has(group));

        this.dressPreview(target);
        this.pageHead(t("lock_slots.name"), t("lock_slots.description"));
        const columns = this.stageColumns(page);
        const { side } = columns;
        side.classList.add("up-sync__side--scroll");
        if (note) this.text({ parent: side, text: note, tone: "muted" });
        const picks = this.container({ parent: side, className: "up-row" });
        this.button({ parent: picks, variant: "ghost", text: t("lock_slots.unpadlocked"), disabled: locked, onClick: () => change(() => this.addUnpadlocked(target, selected)) });
        this.button({ parent: picks, variant: "ghost", text: t("settings.padlock_editor.select_none"), disabled: locked, onClick: () => change(() => selected.clear()) });
        const list = this.container({ parent: this.section({ parent: side, className: "up-sync__zones" }), className: "up-sync__list" });
        this.button({
            parent: side, variant: "primary", className: "up-button--wide", text: t("common.save"),
            disabled: () => locked() || unchanged(),
            onClick: () => {
                if (locked()) return;
                this.draft = null;
                picker.save([...selected]);
            }
        });
        this.placeStage(columns);
        for (const group of AssetGroup.filter(isZoned)) {
            const zone = this.zoneControls(group, () => change(() => selected.delete(group.Name) || selected.add(group.Name)));
            const worn = InventoryGet(target, group.Name);
            zone.status.textContent = worn ? itemDisplayName(worn) : "";
            zone.status.hidden = !worn;
            list.append(zone.row);
            zones.set(group.Name, zone);
        }
        this.followHeight(zones.values());
        this.renderZones(zones, selected, locked());
        return side;
    }

    private addUnpadlocked(target: Character, selected: Set<Group>): void {
        for (const { Name } of AssetGroup.filter(isZoned)) {
            const worn = InventoryGet(target, Name);
            if (worn && !isUltimatePadlock(worn, target)) selected.add(Name);
        }
    }

    private renderZones(zones: ReadonlyMap<Group, ZoneControls>, selected: ReadonlySet<Group>, locked: boolean): void {
        for (const [group, { row, overlays }] of zones) {
            const on = selected.has(group);
            row.classList.toggle("up-zone-row--selected", on);
            row.setAttribute("aria-pressed", String(on));
            row.disabled = locked;
            for (const overlay of overlays) {
                const hovered = overlay.classList.contains("up-zone--hover");
                overlay.className = ["up-el", ...zoneClassNames("available", on, false), ...(hovered ? ["up-zone--hover"] : [])].join(" ");
            }
        }
    }
}
