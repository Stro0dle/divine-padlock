import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { isUltimatePadlock } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { el } from "@/sdk/ui/dom";
import { zoneClassNames } from "@/ui/components/syncSelection";
import { StageScreen, type ZoneControls } from "./StageScreen";
import type { Group, ZonedGroup } from "./padlockEditor/shared";

interface SlotLockArgs {
    target: Character
    groups: readonly Group[]
    locked: () => boolean
    save: (groups: Group[]) => void
}

const isZoned = (group: AssetGroup): group is ZonedGroup => Array.isArray(group.Zone) && group.IsItem();

export class SlotLockScreen extends StageScreen {
    private readonly selected: Set<Group>;
    private readonly zones = new Map<Group, ZoneControls>();

    constructor(private readonly args: SlotLockArgs) {
        super();
        this.selected = new Set(args.groups);
    }

    public get title(): string {
        return nickname(this.args.target);
    }

    protected override get brandImage(): string {
        return PADLOCK_IMAGE;
    }

    protected override onLoad(): void {
        this.dressPreview(this.args.target);
        this.nav({ items: [{ label: t("lock_slots.name"), load: (page) => this.loadSlots(page), run: () => this.drawStage() }] });
    }

    private loadSlots(page: HTMLElement): void {
        this.pageHead(t("lock_slots.name"), t("lock_slots.hint"));
        const columns = this.stageColumns(page);
        const pickers = [this.picker(t("lock_slots.unpadlocked"), () => this.selectUnpadlocked()), this.picker(t("settings.padlock_editor.select_none"), () => this.selected.clear())];
        this.container({ parent: columns.side, className: "up-row" }).append(...pickers);
        const section = this.section({ parent: columns.side, className: "up-sync__zones" });
        const list = this.container({ parent: section, className: "up-sync__list" });
        this.button({
            parent: columns.side, variant: "primary", className: "up-button--wide", text: t("common.save"),
            disabled: this.args.locked,
            onClick: () => this.save()
        });
        this.placeStage(columns);
        this.zones.clear();
        for (const group of AssetGroup.filter(isZoned)) {
            const zone = this.zoneControls(group, () => this.toggleSlot(group.Name));
            const worn = InventoryGet(this.args.target, group.Name);
            zone.status.textContent = worn ? itemDisplayName(worn) : "";
            zone.status.hidden = !worn;
            list.append(zone.row);
            this.zones.set(group.Name, zone);
        }
        this.followHeight(this.zones.values());
        this.render();
    }

    private picker(text: string, pick: () => void): HTMLButtonElement {
        const button = el("button", "up-button up-button--ghost", text);
        button.type = "button";
        button.disabled = this.args.locked();
        button.addEventListener("click", () => {
            pick();
            this.render();
        });
        return button;
    }

    private selectUnpadlocked(): void {
        const { target } = this.args;
        for (const group of this.zones.keys()) {
            const worn = InventoryGet(target, group);
            if (worn && !isUltimatePadlock(worn, target)) this.selected.add(group);
        }
    }

    private toggleSlot(group: Group): void {
        if (this.args.locked()) return;
        if (!this.selected.delete(group)) this.selected.add(group);
        this.render();
    }

    private render(): void {
        for (const [group, { row, overlays }] of this.zones) {
            const on = this.selected.has(group);
            row.classList.toggle("up-zone-row--selected", on);
            row.setAttribute("aria-pressed", String(on));
            row.disabled = this.args.locked();
            for (const overlay of overlays) {
                const hovered = overlay.classList.contains("up-zone--hover");
                overlay.className = ["up-el", ...zoneClassNames("available", on, false), ...(hovered ? ["up-zone--hover"] : [])].join(" ");
            }
        }
    }

    private save(): void {
        if (this.args.locked()) return;
        this.args.save([...this.selected]);
        this.exit();
    }
}
