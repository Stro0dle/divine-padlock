import { sanitizeSlotTerms, type SlotTerms, type SlotTimers } from "@/core/slotLock";
import { timerEnd } from "@/core/timerRules";
import { eventTime } from "@/features/padlock/clock";
import { isUltimatePadlock } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { itemDisplayName } from "@/sdk/characters";
import { leftLabel } from "@/ui/components/labels";
import { zoneClassNames } from "@/ui/components/syncSelection";
import type { ZoneControls } from "./StageScreen";
import { TimerScreen } from "./TimerScreen";
import { tx, type Group, type ZonedGroup } from "./padlockEditor/shared";

interface SlotPicker {
    target: Character
    terms: SlotTerms | undefined
    note: string | undefined
    locked: () => boolean
    save: (terms: SlotTerms) => void
}

const TABS = ["slots", "timer", "access"] as const;

interface SlotDraft { selected: Set<Group>; timers: SlotTimers }

const termsOf = ({ selected, timers }: SlotDraft): SlotTerms => sanitizeSlotTerms({ groups: [...selected].sort(), timers });
const draftOf = (terms: SlotTerms | undefined): SlotDraft => ({ selected: new Set(terms?.groups), timers: sanitizeSlotTerms(terms ?? {}).timers ?? {} });
const sameTimer = (left: SlotTimers, right: SlotTimers, group: Group): boolean =>
    JSON.stringify(termsOf({ selected: new Set([group]), timers: left })) === JSON.stringify(termsOf({ selected: new Set([group]), timers: right }));

const isZoned = (group: AssetGroup): group is ZonedGroup => Array.isArray(group.Zone) && group.IsItem();

export abstract class SlotPage extends TimerScreen {
    // Kept when the page reloads, so a choice not saved yet isn't lost.
    private draft: SlotDraft | null = null;
    private tab: typeof TABS[number] = "slots";
    private timerSlot: Group | null = null;

    protected loadSlots(page: HTMLElement, picker: SlotPicker): HTMLElement {
        const { target, terms, note, locked } = picker;
        const draft = this.draft ?? draftOf(terms);
        const { selected, timers } = draft;
        const hidden = (group: Group) => target.IsPlayer() && !!timers[group]?.hideTimer && locked();
        let saved = JSON.stringify(termsOf(draftOf(terms)));
        const unchanged = () => JSON.stringify(termsOf(draft)) === saved;
        this.onDispose(() => {
            this.draft = unchanged() ? null : draft;
        });
        const zones = new Map<Group, ZoneControls>();
        const change = (pick: () => void) => {
            if (locked()) return;
            pick();
            show("slots");
            this.renderZones(zones, selected, locked());
        };

        this.dressPreview(target);
        this.pageHead(t("lock_slots.name"), t("lock_slots.description"));
        const columns = this.stageColumns(page);
        const { side } = columns;
        if (note) this.text({ parent: side, text: note, tone: "muted" });
        const tabs = this.container({ parent: side });
        const slots = this.container({ parent: side, className: "up-sync__tab" });
        const timing = this.container({ parent: side, className: "up-sync__tab up-sync__tab--access" });
        const access = this.container({ parent: side, className: "up-sync__tab up-sync__tab--access" });
        const pages = { slots, timer: timing, access };
        const show = (tab: typeof TABS[number]) => {
            this.tab = tab;
            for (const key of TABS) pages[key].hidden = key !== tab;
            save.hidden = tab === "access";
        };
        this.segmented<typeof TABS[number]>({
            parent: tabs,
            label: t("lock_slots.name"),
            items: [{ label: t("lock_slots.tab"), value: "slots" }, { label: t("lock_slots.timer"), value: "timer" }, { label: t("settings.remote_control.access_title"), value: "access" }],
            value: () => this.tab,
            onChange: (tab) => {
                show(tab);
                if (tab === "timer") this.reload();
            }
        });
        const picks = this.container({ parent: slots, className: "up-row" });
        this.button({ parent: picks, variant: "ghost", text: t("lock_slots.unpadlocked"), disabled: locked, onClick: () => change(() => this.addUnpadlocked(target, selected)) });
        this.button({ parent: picks, variant: "ghost", text: t("settings.padlock_editor.select_none"), disabled: locked, onClick: () => change(() => selected.clear()) });
        const list = this.container({ parent: this.section({ parent: slots, className: "up-sync__zones" }), className: "up-sync__list" });
        if (this.tab === "timer") this.slotTimer(timing, draft, hidden, locked);
        const save = this.button({
            parent: side, variant: "primary", className: "up-button--wide", text: t("common.save"),
            disabled: () => locked() || unchanged(),
            onClick: () => {
                if (locked()) return;
                saved = JSON.stringify(termsOf(draft));
                picker.save(termsOf(draft));
            }
        });
        show(this.tab);
        this.placeStage(columns);
        for (const group of AssetGroup.filter(isZoned)) {
            const { Name } = group;
            const zone = this.zoneControls(group, () => {
                if (this.tab === "timer" && selected.has(Name)) this.openTimer(Name);
                else change(() => selected.delete(Name) || selected.add(Name));
            });
            const worn = InventoryGet(target, Name);
            this.onRefresh(() => {
                const end = selected.has(Name) ? timerEnd(timers[Name] ?? {}) : null;
                const left = end !== null && (hidden(Name) ? tx("timer_hidden") : leftLabel(end, eventTime()));
                const text = [worn && itemDisplayName(worn), left].filter(Boolean).join(" · ");
                if (zone.status.textContent !== text) zone.status.textContent = zone.status.title = text;
                zone.status.hidden = text === "";
            });
            list.append(zone.row);
            zones.set(group.Name, zone);
        }
        this.followHeight(zones.values());
        this.renderZones(zones, selected, locked());
        return access;
    }

    private openTimer(group: Group): void {
        this.timerSlot = group;
        this.reload();
    }

    private slotTimer(parent: HTMLElement, { selected, timers }: SlotDraft, hidden: (group: Group) => boolean, locked: () => boolean): void {
        const groups = AssetGroup.filter(isZoned).filter(({ Name }) => selected.has(Name));
        if (groups.length === 0) {
            this.text({ parent, text: t("lock_slots.timer_empty"), tone: "muted" });
            return;
        }
        const current = (groups.find(({ Name }) => Name === this.timerSlot) ?? groups[0]!).Name;
        const section = this.section({ parent });
        this.segmented({
            parent: this.row({ parent: section, label: t("lock_slots.timer_slot") }),
            menu: true,
            label: t("lock_slots.timer_slot"),
            items: groups.map(({ Name, Description }) => ({ label: Description, value: Name })),
            value: current,
            onChange: (group) => this.openTimer(group)
        });
        const timer = timers[current] ??= {};
        const others = groups.map(({ Name }) => Name).filter((group) => group !== current);
        this.timerSections(parent, { timer, hidden: hidden(current), disabled: locked, outdated: undefined, removal: { label: tx("remove_on_timer_label"), description: t("lock_slots.remove_description") } });
        if (others.length === 0 || hidden(current)) return;
        this.button({
            parent, variant: "ghost", text: t("lock_slots.timer_all"),
            disabled: () => locked() || others.every((group) => sameTimer(timers, { [group]: timer }, group)),
            onClick: () => {
                for (const group of others) timers[group] = { ...timer };
            }
        });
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
