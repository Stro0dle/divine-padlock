/**
 * The mod's settings window: one shell with a side navigation (overview, padlock, profiles,
 * remote control).
 */
import {
    createElement, BookMarked, Bug, Code2, Eye, LayoutDashboard, LockKeyhole, Newspaper, Pencil, Radio,
    Shield, ShieldCheck, Trash2, Users
} from "lucide";
import { MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { showChangelog } from "@/changelog";
import { PUT_ROLES, PutRole, REMOTE_ROLES, RemoteRole } from "@/core/roles";
import type { PadlockProfile } from "@/core/types";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { closeModal } from "@/sdk/ui/modal";
import { closeScreens, el, Screen } from "@/sdk/ui/screen";
import { modStorage, saveStorage } from "@/storage";
import { baseLockLabel, roleLabel } from "../labels";
import { PadlockEditorScreen } from "./PadlockEditorScreen";

/** Settings that weaken the padlocks are frozen while at least one padlock is worn. */
const wearsPadlocks = () => Object.keys(modStorage.padlock.locks ?? {}).length > 0;

/** Turns strict mode on and applies it to the padlocks already worn. */
function enableStrictMode(): void {
    const padlock = modStorage.padlock;
    padlock.strict = true;
    for (const config of [...Object.values(padlock.locks ?? {}), ...(padlock.synced ?? [])]) {
        if (!config) continue;
        config.preventCheatButtons = true;
        config.preventCheatCommands = true;
    }
    logPadlockEvent({ kind: "strict_enabled" });
    saveStorage();
}

function chip(text: string, tone?: "ok" | "info" | "warn" | "danger" | "accent"): HTMLElement {
    return el("span", `up-chip${tone ? ` up-chip--${tone}` : ""}`, text);
}

/** Page shown when the window opens again (e.g. back from the profile editor). */
let lastPage = 0;

export class MainScreen extends Screen {
    public get title(): string {
        return MOD_NAME;
    }

    protected override get subtitle(): string {
        return `${t("settings.main.subtitle")} · v${MOD_VERSION}`;
    }

    protected override get icon(): SVGElement {
        return createElement(LockKeyhole);
    }

    protected override onLoad(): void {
        this.nav({
            initial: lastPage,
            onSelect: (index) => {
                lastPage = index;
            },
            note: `${MOD_NAME} ${MOD_VERSION}`,
            items: [
                { label: t("settings.main.overview"), icon: createElement(LayoutDashboard), load: (page) => this.loadOverview(page) },
                { label: t("settings.padlock.name"), icon: createElement(LockKeyhole), load: (page) => this.loadPadlock(page) },
                { label: t("settings.profiles.name"), icon: createElement(BookMarked), load: (page) => this.loadProfiles(page) },
                { label: t("settings.remote_control.name"), icon: createElement(Radio), load: (page) => this.loadRemoteControl(page) }
            ]
        });
    }

    /* -------------------------------- overview -------------------------------- */

    private stat(parent: HTMLElement, icon: SVGElement, label: string, value: string): void {
        const element = this.container({ parent, className: "up-stat" });
        const mark = el("div", "up-stat__icon");
        mark.append(icon);
        const texts = el("div");
        texts.append(el("p", "up-stat__label", label), el("p", "up-stat__value", value));
        element.append(mark, texts);
    }

    private loadOverview(page: HTMLElement): void {
        const hero = this.container({ parent: page, className: "up-hero" });
        const mark = el("div", "up-hero__mark");
        mark.append(createElement(LockKeyhole));
        const texts = el("div");
        texts.append(el("h2", "up-hero__title", MOD_NAME), el("p", "up-hero__text", t("settings.main.tagline")));
        hero.append(mark, texts);

        const stats = this.container({ parent: page, className: "up-grid up-grid--4" });
        const padlock = modStorage.padlock;
        this.stat(stats, createElement(LockKeyhole), t("settings.main.worn_padlocks"), String(Object.keys(padlock.locks ?? {}).length));
        this.stat(stats, createElement(Shield), t("settings.main.padlocks_status"), padlock.enabled ? t("common.on") : t("common.off"));
        this.stat(stats, createElement(ShieldCheck), t("settings.padlock.strict_title"), padlock.strict ? t("common.on") : t("common.off"));
        this.stat(stats, createElement(BookMarked), t("settings.profiles.name"), String(padlock.profiles?.length ?? 0));

        const columns = this.container({ parent: page, className: "up-grid up-grid--2" });
        const display = this.section({ parent: columns, title: t("settings.main.display"), icon: createElement(Eye) });
        this.toggle({
            parent: display,
            label: t("settings.main.show_room_indicator"),
            checked: modStorage.misc.showRoomIndicator ?? true,
            onChange: (checked) => {
                modStorage.misc.showRoomIndicator = checked;
            }
        });

        const links = this.section({ parent: columns, title: t("settings.main.links"), icon: createElement(Newspaper) });
        const row = this.container({ parent: links, className: "up-row" });
        this.button({ parent: row, text: t("settings.main.changelog"), icon: createElement(Newspaper), variant: "primary", onClick: showChangelog });
        if (MOD_REPOSITORY_URL) {
            this.button({ parent: row, text: t("settings.main.source_code"), icon: createElement(Code2), href: MOD_REPOSITORY_URL });
            this.button({ parent: row, text: t("settings.main.report_bug"), icon: createElement(Bug), href: `${MOD_REPOSITORY_URL}/issues` });
        }
    }

    /* --------------------------------- padlock -------------------------------- */

    private loadPadlock(page: HTMLElement): void {
        this.pageHead(page, t("settings.padlock.name"), t("settings.padlock.description"));
        const columns = this.container({ parent: page, className: "up-grid up-grid--2" });
        const left = this.container({ parent: columns, className: "up-stack" });
        const right = this.container({ parent: columns, className: "up-stack" });

        const access = this.section({ parent: left, title: t("settings.padlock.access_title"), icon: createElement(LockKeyhole) });
        this.toggle({
            parent: access,
            label: t("settings.enabled"),
            description: t("settings.padlock.enabled_description"),
            checked: () => !!modStorage.padlock.enabled,
            disabled: () => wearsPadlocks(),
            onChange: (checked) => {
                if (wearsPadlocks()) return;
                modStorage.padlock.enabled = checked;
            }
        });
        if (wearsPadlocks()) this.text({ parent: access, text: t("settings.padlock.locked_while_worn"), tone: "small" });
        this.text({ parent: access, text: t("settings.padlock.minimum_role_to_put_padlock"), className: "up-field-label" });
        this.segmented({
            parent: access,
            label: t("settings.padlock.minimum_role_to_put_padlock"),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: modStorage.padlock.putMinimumRole ?? PutRole.PUBLIC,
            onChange: (value) => {
                modStorage.padlock.putMinimumRole = value;
            }
        });

        const strict = this.section({
            parent: right,
            title: t("settings.padlock.strict_title"),
            description: t("settings.padlock.strict_description"),
            icon: createElement(ShieldCheck),
            aside: [chip(modStorage.padlock.strict ? t("common.on") : t("common.off"), modStorage.padlock.strict ? "ok" : undefined)]
        });
        if (modStorage.padlock.strict) {
            this.button({
                parent: strict,
                text: t("settings.padlock.strict_disable"),
                disabled: () => wearsPadlocks(),
                onClick: () => {
                    if (wearsPadlocks()) return;
                    modStorage.padlock.strict = false;
                    saveStorage();
                    this.reloadPage();
                }
            });
            if (wearsPadlocks()) this.text({ parent: strict, text: t("settings.padlock.strict_tooltip"), tone: "small" });
        } else {
            this.button({
                parent: strict,
                text: t("settings.padlock.strict_enable"),
                variant: "primary",
                onClick: async () => {
                    if (!(await confirmDialog(t("dialogs.confirm_strict_mode")))) return;
                    enableStrictMode();
                    this.reloadPage();
                }
            });
        }
        this.text({ parent: right, text: t("settings.padlock.escape_tip"), tone: "callout" });
    }

    /** Rebuilds the open page (after a change that alters its layout). */
    private reloadPage(): void {
        this.unload();
        this.load();
    }

    /* -------------------------------- profiles -------------------------------- */

    private profileMeta(profile: PadlockProfile): HTMLElement[] {
        const meta: HTMLElement[] = [];
        if (profile.baseLock) meta.push(chip(baseLockLabel(profile.baseLock), "accent"));
        if (profile.minimumRole) meta.push(chip(roleLabel(profile.minimumRole)));
        if (profile.memberNumbers?.length) meta.push(chip(`${profile.memberNumbers.length} × ${t("settings.padlock_editor.member_numbers")}`));
        if (profile.combination?.value) {
            meta.push(chip(profile.combination.type === "pin" ? t("settings.padlock_editor.pin_placeholder") : t("settings.padlock_editor.password_placeholder"), "info"));
        }
        if (profile.unlockTime) meta.push(chip(new Date(profile.unlockTime).toLocaleString(), "warn"));
        return meta;
    }

    private loadProfiles(page: HTMLElement): void {
        this.pageHead(page, t("settings.profiles.name"), t("settings.profiles.description"));
        const profiles = modStorage.padlock.profiles ?? [];
        if (profiles.length === 0) {
            const empty = this.container({ parent: page, className: "up-empty" });
            empty.append(createElement(BookMarked), el("p", "up-text", t("settings.profiles.profiles_empty")));
            return;
        }
        const list = this.container({ parent: page, className: "up-list" });
        for (const profile of profiles) {
            const row = this.container({ parent: list, className: "up-list__row" });
            const texts = el("div", "up-list__texts");
            const meta = el("div", "up-list__meta");
            meta.append(...this.profileMeta(profile));
            texts.append(el("p", "up-list__title", profile.name), meta);
            row.append(texts);
            this.button({
                parent: row, text: t("settings.profiles.edit"), icon: createElement(Pencil),
                onClick: () => this.open(new PadlockEditorScreen({ mode: "profile", profile }))
            });
            this.button({
                parent: row, icon: createElement(Trash2), variant: "danger",
                tooltip: { text: t("common.delete"), side: "left" },
                onClick: async () => {
                    if (!(await confirmDialog(t("dialogs.confirm_config_deleting")))) return;
                    modStorage.padlock.profiles = (modStorage.padlock.profiles ?? []).filter((p) => p !== profile);
                    saveStorage();
                    this.reloadPage();
                }
            });
        }
    }

    /* ----------------------------- remote control ----------------------------- */

    private loadRemoteControl(page: HTMLElement): void {
        this.pageHead(page, t("settings.remote_control.name"), t("settings.remote_control.description"));
        const columns = this.container({ parent: page, className: "up-grid up-grid--2" });
        const access = this.section({ parent: columns, title: t("settings.remote_control.access_title"), icon: createElement(Radio) });
        this.toggle({
            parent: access,
            label: t("settings.enabled"),
            description: t("settings.remote_control.enabled_description"),
            checked: !!modStorage.remoteControl.enabled,
            onChange: (checked) => {
                modStorage.remoteControl.enabled = checked;
            }
        });
        this.toggle({
            parent: access,
            label: t("settings.remote_control.notify_others"),
            description: t("settings.remote_control.notify_others_description"),
            checked: modStorage.remoteControl.notifyOthers ?? true,
            onChange: (checked) => {
                modStorage.remoteControl.notifyOthers = checked;
            }
        });

        const who = this.section({
            parent: columns,
            title: t("settings.remote_control.minimum_role_to_connect_remotely"),
            icon: createElement(Users)
        });
        this.segmented({
            parent: who,
            vertical: true,
            label: t("settings.remote_control.minimum_role_to_connect_remotely"),
            items: REMOTE_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: modStorage.remoteControl.connectMinimumRole ?? RemoteRole.FRIEND,
            onChange: (value) => {
                modStorage.remoteControl.connectMinimumRole = value;
            }
        });
    }

    /** Leaves the mod settings entirely, back to BC's extension list. */
    public override exit(): void {
        closeModal();
        saveStorage();
        closeScreens();
        void PreferenceSubscreenExtensionsClear();
    }
}
