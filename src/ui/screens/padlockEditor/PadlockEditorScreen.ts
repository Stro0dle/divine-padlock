import { faCheck } from "@fortawesome/free-solid-svg-icons";
import { icon } from "@/sdk/ui/icons";
import { isConfigField } from "@/core/configChanges";
import type { PadlockEvent } from "@/core/eventLog";
import { publicConfig } from "@/core/syncGroups";
import { OPTION_FLAGS, type PadlockConfig, type PadlockProfile } from "@/core/types";
import type { PadlockUpdate } from "@/core/updates";
import { syncPlayerPadlocks } from "@/features/padlock/network/actions";
import { announceConfigChange } from "@/features/padlock/announce";
import { playerEventLog } from "@/features/padlock/eventLog";
import { returnFromInspectScreen } from "@/features/padlock/integration/inspect";
import { fetchEventLog } from "@/features/padlock/keys/wearerRequests";
import { fetchRemoteEventLog, hasRemoteSync, queuePadlockSync } from "@/features/remoteControl/padlockChanges";
import { sendPadlockSync } from "@/features/padlock/network/network";
import { canSetKeyHolderRoleOn, canUseBaseLockOn, hasKeyToPadlock, isGroupSyncedWithConfig, isUltimatePadlock } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { assetDisplayName, findCharacter, nickname } from "@/sdk/characters";
import { el } from "@/sdk/ui/dom";
import type { NavItem } from "@/sdk/ui/options";
import { toasts } from "@/sdk/ui/toasts";
import { formatDateTime } from "@/ui/components/labels";
import { playerProfiles } from "@/ui/components/profiles";
import { SyncSelection, zoneClassNames, type SyncZone, type ZoneStatus } from "@/ui/components/syncSelection";
import { appendLegend, bindZone, canvasRectOf, chip, CURRENT_SOURCE, DEFAULT_STAGE, zoneStatusLabel, FIELD_LABELS, pagerButton, paintPaper, previewIn, tx, type CanvasRect, type Group, type ZonedGroup } from "./shared";
import { EditorPages } from "./EditorPages";

let previewCharacter: Character | null = null;

interface ZoneControls {
    row: HTMLButtonElement
    status: HTMLElement
    overlays: HTMLElement[]
    place: () => void
}

export class PadlockEditorScreen extends EditorPages {
    private readonly selection = new SyncSelection<Group>();
    private syncSource: string = CURRENT_SOURCE;
    private preview = previewIn(DEFAULT_STAGE);
    private sheet: CanvasRect | null = null;

    private loadLogPage(page: HTMLElement): void {
        this.pageHead(tx("tabs.log"), tx("log_description"));
        const section = this.section({ parent: page });
        const list = this.container({ parent: section, className: "up-event-log" });
        const pager = this.container({ parent: section, className: "up-row up-row--end" });
        const PER_PAGE = 10;
        let current = 0;
        const render = (events: readonly PadlockEvent[] | null) => {
            list.replaceChildren();
            pager.replaceChildren();
            if (events === null || events.length === 0) {
                list.append(el("div", "up-empty", events === null ? tx("log_unavailable") : tx("log_empty")));
                return;
            }
            const newest = [...events].reverse();
            const pages = Math.ceil(newest.length / PER_PAGE);
            current = Math.min(current, pages - 1);
            for (const event of newest.slice(current * PER_PAGE, (current + 1) * PER_PAGE)) list.append(this.renderEvent(event));
            if (pages <= 1) return;
            const step = (label: string, target: number) => pagerButton(label, target < 0 || target >= pages, () => {
                current = target;
                render(events);
            });
            pager.append(
                step(tx("log_previous"), current - 1),
                el("span", "up-text up-text--small", tx("log_page", { current: current + 1, total: pages })),
                step(tx("log_next"), current + 1)
            );
        };
        if (this.target.IsPlayer()) {
            render(playerEventLog());
            return;
        }
        list.append(el("div", "up-empty", tx("log_loading")));
        const log = this.isInspect && hasRemoteSync(this.target) ? fetchRemoteEventLog(this.target) : fetchEventLog(this.target);
        void log.then((events) => {
            if (list.isConnected) render(events);
        });
    }

    private renderEvent(event: PadlockEvent): HTMLElement {
        const row = el("div", "up-event-log__row");
        const parts = [tx(`log_kinds.${event.kind}`)];
        if (event.group) {
            const group = AssetGroupGet(this.target.AssetFamily, event.group as AssetGroupName);
            parts.push(group?.Description ?? event.group);
        }
        if (event.by !== undefined) {
            const who = findCharacter(event.by);
            parts.push(who ? `${nickname(who)} (${event.by})` : `#${event.by}`);
        }
        if (event.kind === "config_changed") {
            const fields = (event.detail ?? "").split(",").filter(isConfigField);
            if (fields.length > 0) parts.push(fields.map((field) => tx(FIELD_LABELS[field])).join(", "));
        } else if (event.detail) {
            parts.push(assetDisplayName(event.group, event.detail, this.target.AssetFamily));
        }
        row.append(el("span", "up-event-log__time", formatDateTime(event.t)), el("span", "", parts.join(" · ")));
        if (event.kind === "bypass_blocked" || event.kind === "clock_changed" || event.kind === "combination_lockout") {
            row.classList.add("up-event-log__row--warning");
        }
        return row;
    }

    private get syncProfile(): PadlockProfile | null {
        if (this.syncSource === CURRENT_SOURCE) return null;
        return playerProfiles().find((p) => p.name === this.syncSource) ?? null;
    }

    private syncConfig(): PadlockConfig {
        const profile = this.syncProfile;
        if (profile) {
            const { name: _name, combination, ...config } = profile;
            return combination?.value ? { ...config, combination: { type: combination.type } } : config;
        }
        const { owner: _owner, ...config } = this.settings;
        return publicConfig(config);
    }

    private padlockGroups(): ZonedGroup[] {
        const groups: ZonedGroup[] = [];
        for (const group of AssetGroup) {
            if (!Array.isArray(group.Zone) || !group.IsItem()) continue;
            const item = InventoryGet(this.target, group.Name);
            if (item && isUltimatePadlock(item, this.target)) groups.push(group as ZonedGroup);
        }
        return groups;
    }

    private zoneStatus(group: Group, config: PadlockConfig): ZoneStatus {
        const allowed = hasKeyToPadlock(group, Player, this.target) &&
            (config.baseLock === undefined || canUseBaseLockOn(Player, this.target, this.settings.owner, config.baseLock)) &&
            (config.minimumRole === undefined || canSetKeyHolderRoleOn(Player, this.target, config.minimumRole));
        if (!allowed) return "limited";
        return isGroupSyncedWithConfig(this.target, group, config) ? "synced" : "available";
    }

    private async syncSelectedZones(): Promise<void> {
        if (this.selection.size === 0) return;
        const config = this.syncConfig();
        const update: PadlockUpdate = {
            baseLock: config.baseLock,
            minimumRole: config.minimumRole,
            memberNumbers: config.memberNumbers,
            note: config.note,
            preventCheatCommands: config.preventCheatCommands,
            preventCheatButtons: config.preventCheatButtons,
            penaltyMinutes: config.penaltyMinutes ?? 0,
            unlockTime: config.unlockTime,
            combinationToUnlock: this.unlock.value || undefined
        };
        for (const flag of OPTION_FLAGS) update[flag] = !!config[flag];
        const profile = this.syncProfile;
        if (profile?.combination?.value) {
            update.combinationToLock = { ...profile.combination };
        } else if (!profile && this.lock.changed) {
            update.combinationToLock = { type: this.lock.type, value: this.lock.value };
        }
        const inheritFrom = !profile ? this.group! : undefined;
        const groups = this.selection.values();
        if (this.target.IsPlayer()) {
            if ((await syncPlayerPadlocks(Player, groups, update, inheritFrom)).changed) announceConfigChange(Player);
        }
        else if (this.remote) queuePadlockSync(this.target, groups, update, config, inheritFrom);
        else sendPadlockSync(this.target, groups, update, inheritFrom);
        this.exit();
        toasts.success({ message: t("toasts.profile_applied"), duration: 3000 });
    }

    private zoneControls(group: ZonedGroup, preview: Character, onClick: () => void, onHover: (on: boolean) => void): ZoneControls {
        const row = el("button", "up-zone-row");
        row.type = "button";
        const tick = el("span", "up-zone-row__tick");
        tick.append(icon(faCheck));
        const status = el("span", "up-chip");
        row.append(tick, el("span", "up-zone-row__name", group.Description), status);
        if (group.Name === this.group) row.append(chip(tx("zone_current"), "accent"));
        bindZone(row, onClick, onHover);
        const at = this.preview;
        const boxes = group.Zone.map((zone) => ({ zone, box: { x: 0, y: 0, width: 0, height: 0, fontSize: 2.2, tooltip: group.Description } }));
        const place = () => {
            for (const { zone, box } of boxes) {
                [box.x, box.y, box.width, box.height] = DialogGetCharacterZone(preview, zone, at.x, at.y, at.zoom, preview.HeightRatio);
            }
        };
        place();
        const overlays = boxes.map(({ box }) => {
            const overlay = this.button(box);
            overlay.className = "up-el up-zone";
            bindZone(overlay, onClick, onHover);
            return overlay;
        });
        return { row, status, overlays, place };
    }

    private loadSyncPage(page: HTMLElement): void {
        const preview = previewCharacter!;
        const sheet = page.parentElement!;
        page.classList.add("up-main--fill");
        sheet.classList.add("up-book__page--window");
        this.onDispose(() => {
            page.classList.remove("up-main--fill");
            sheet.classList.remove("up-book__page--window");
        });
        this.pageHead(tx("tabs.syncing"), tx("sync_source_description"));
        const layout = this.container({ parent: page, className: "up-sync" });
        const left = this.container({ parent: layout, className: "up-sync__side" });
        const stageColumn = this.container({ parent: layout });

        const source = this.section({ parent: left });
        this.select({
            parent: this.row({ parent: source, label: tx("sync_source") }),
            className: "up-popup",
            options: [
                { value: CURRENT_SOURCE, label: tx("current_config_description") },
                ...this.profileOptions()
            ],
            value: this.syncSource,
            onChange: (value) => {
                this.syncSource = value;
                refresh();
            }
        });

        const selectAll = el("button", "up-button up-button--ghost", tx("select_all"));
        const selectNone = el("button", "up-button up-button--ghost", tx("select_none"));
        for (const button of [selectAll, selectNone]) button.type = "button";
        const zonesSection = this.section({
            parent: left, className: "up-sync__zones",
            title: tx("sync_zones"), description: tx("sync_hint"), aside: [selectAll, selectNone]
        });
        const list = this.container({ parent: zonesSection, className: "up-sync__list" });
        appendLegend(this.container({ parent: zonesSection, className: "up-legend" }));
        const syncButton = this.button({
            parent: left, variant: "primary", className: "up-button--wide",
            text: this.syncButtonLabel(),
            disabled: () => this.selection.size === 0,
            onClick: () => void this.syncSelectedZones()
        });

        this.sheet = canvasRectOf(sheet);
        const stage = canvasRectOf(stageColumn) ?? DEFAULT_STAGE;
        this.preview = previewIn(stage);
        this.container({ ...stage, className: "up-stage" });

        const groups = this.padlockGroups();
        let zones: SyncZone<Group>[] = [];
        const controls = new Map<Group, ZoneControls>();

        const toggle = (group: Group) => {
            const zone = zones.find((z) => z.group === group);
            if (!zone) return;
            this.selection.toggle(zone);
            render();
        };
        const hover = (group: Group, on: boolean) => {
            const zone = controls.get(group);
            zone?.row.classList.toggle("up-zone-row--hover", on);
            for (const overlay of zone?.overlays ?? []) overlay.classList.toggle("up-zone--hover", on);
        };

        for (const group of groups) {
            const zone = this.zoneControls(group, preview, () => toggle(group.Name), (on) => hover(group.Name, on));
            list.append(zone.row);
            controls.set(group.Name, zone);
        }
        if (groups.length === 0) list.append(el("div", "up-empty", tx("sync_nothing")));

        let placedFor = `${preview.HeightModifier}:${preview.HeightRatio}:${preview.HeightRatioProportion}`;
        this.onRefresh(() => {
            const offset = `${preview.HeightModifier}:${preview.HeightRatio}:${preview.HeightRatioProportion}`;
            if (offset === placedFor) return;
            placedFor = offset;
            for (const zone of controls.values()) zone.place();
            this.relayout();
        });

        const render = () => {
            for (const zone of zones) this.renderZone(zone, controls.get(zone.group)!);
            const label = syncButton.querySelector(".up-button__label");
            if (label) label.textContent = this.syncButtonLabel();
        };
        const refresh = () => {
            const config = this.syncConfig();
            zones = groups.map((group) => ({ group: group.Name, status: this.zoneStatus(group.Name, config) }));
            this.selection.retain(zones);
            render();
        };
        selectAll.addEventListener("click", () => {
            this.selection.selectAll(zones);
            render();
        });
        selectNone.addEventListener("click", () => {
            this.selection.clear();
            render();
        });
        refresh();
    }

    private renderZone(zone: SyncZone<Group>, controls: ZoneControls): void {
        const selected = this.selection.has(zone.group);
        const current = zone.group === this.group;
        controls.row.classList.toggle("up-zone-row--selected", selected);
        controls.row.disabled = zone.status === "limited" && !selected;
        controls.row.setAttribute("aria-pressed", String(selected));
        const [label, tone] = zoneStatusLabel(zone.status);
        controls.status.textContent = current && this.syncSource === CURRENT_SOURCE && zone.status !== "limited" ? "" : label;
        controls.status.className = `up-chip up-chip--${tone}`;
        for (const overlay of controls.overlays) {
            const hovered = overlay.classList.contains("up-zone--hover");
            overlay.className = ["up-el", ...zoneClassNames(zone.status, selected, current), ...(hovered ? ["up-zone--hover"] : [])].join(" ");
        }
    }

    private profileOptions(): { value: string; label: string; group: string; disabled?: boolean }[] {
        const group = t("settings.profiles.name");
        const profiles = playerProfiles();
        if (profiles.length === 0) return [{ value: "\0none", label: tx("sync_no_profiles"), group, disabled: true }];
        return profiles.map((profile) => ({ value: profile.name, label: profile.name, group }));
    }

    private syncButtonLabel(): string {
        const count = this.selection.size;
        if (count === 0) return tx("sync_none");
        return count === 1 ? tx("sync_count_one") : tx("sync_count", { count });
    }

    private runSyncPage(): void {
        const preview = previewCharacter;
        if (!preview) return;
        if (this.sheet) paintPaper(this.sheet);
        const { x, y, zoom } = this.preview;
        DrawCharacter(preview, x, y, zoom, true);
    }

    protected override onLoad(): void {
        if (this.isInspect) {
            previewCharacter ??= CharacterCreate(Player.AssetFamily, CharacterType.NPC, "UltimatePadlock_PreviewCharacter");
            ServerAppearanceLoadFromBundle(previewCharacter, previewCharacter.AssetFamily, ServerAppearanceBundle(this.target.Appearance));
            CharacterRefresh(previewCharacter, false);
        }

        const items: (NavItem & { footer: boolean })[] = [];
        if (this.opaque) {
            this.nav({ items: [{ label: tx("tabs.general"), load: (page) => this.loadOpaquePage(page) }] });
            return;
        }
        if (this.isInspect) items.push({ label: tx("tabs.general"), footer: false, load: (page) => this.loadOverviewPage(page) });
        items.push(
            { label: tx("tabs.locking"), footer: true, load: (page) => this.loadLockingPage(page) },
            {
                label: tx("tabs.key_holders"), footer: true,
                load: (page) => this.loadKeyHoldersPage(page),
                unload: () => {
                    this.memberNumbersEditor?.commitPending();
                    this.memberNumbersEditor = null;
                }
            },
            { label: tx("tabs.note"), footer: true, load: (page) => this.loadNotePage(page) },
            { label: tx("tabs.advanced"), footer: true, load: (page) => this.loadProtectionPage(page) }
        );
        const remoteSync = this.isInspect && hasRemoteSync(this.target);
        if (this.isInspect && (this.inRoom || remoteSync)) {
            items.push({ label: tx("tabs.log"), footer: false, load: (page) => this.loadLogPage(page) });
        }
        if (this.isInspect && (!this.remote || remoteSync)) {
            items.push({
                label: tx("tabs.syncing"), footer: false,
                load: (page) => this.loadSyncPage(page), run: () => this.runSyncPage()
            });
        }

        const footer = el("div", "up-footer");
        const note = el("span", "up-footer__note");
        footer.append(note);
        const { column } = this.nav({
            items,
            onSelect: (index) => {
                footer.hidden = !items[index].footer;
            }
        });
        column.append(footer);
        this.button({
            parent: footer, text: t("common.save"), variant: "primary",
            disabled: () => !this.canEdit(),
            onClick: () => void this.save()
        });
        this.onRefresh(() => {
            const text = this.canEdit() ? "" : tx("read_only");
            if (note.textContent !== text) note.textContent = text;
        });
    }

    protected override onExit(): void {
        if (this.isInspect) returnFromInspectScreen();
    }
}
