/**
 * The mod's settings window: one shell with a side navigation (overview, padlock, profiles,
 * remote control).
 */
import { faBookmark, faGauge, faLock, faTowerBroadcast, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { icon } from "@/sdk/ui/icons";
import { MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { showChangelog } from "@/changelog";
import { PUT_ROLES, PutRole, REMOTE_ROLES, RemoteRole } from "@/core/roles";
import type { PadlockProfile } from "@/core/types";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { closeModal } from "@/sdk/ui/modal";
import { closeScreens, el, Screen, TINT } from "@/sdk/ui/screen";
import { modStorage, saveStorage } from "@/storage";
import { baseLockLabel, formatDateTime, roleLabel } from "../labels";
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

/** Page shown when the window opens again (e.g. back from the profile editor). */
let lastPage = 0;

export class MainScreen extends Screen {
    public get title(): string {
        return MOD_NAME;
    }

    protected override get subtitle(): string {
        return `${t("settings.main.subtitle")} · v${MOD_VERSION}`;
    }

    protected override onLoad(): void {
        this.nav({
            initial: lastPage,
            onSelect: (index) => {
                lastPage = index;
            },
            items: [
                { label: t("settings.main.overview"), icon: icon(faGauge), tint: TINT.gray, load: (page) => this.loadOverview(page) },
                { label: t("settings.padlock.name"), icon: icon(faLock), tint: TINT.bronze, load: (page) => this.loadPadlock(page) },
                { label: t("settings.profiles.name"), icon: icon(faBookmark), tint: TINT.purple, load: (page) => this.loadProfiles(page) },
                { label: t("settings.remote_control.name"), icon: icon(faTowerBroadcast), tint: TINT.blue, load: (page) => this.loadRemoteControl(page) }
            ]
        });
    }

    /** Row showing a read-only value. */
    private value(parent: HTMLElement, label: string, value: string): void {
        this.row({ parent, label }).append(el("span", "up-form-row__value", value));
    }

    /** Full-width row that opens something (a page, a link). */
    private link(parent: HTMLElement, text: string, action: { onClick?: () => void; href?: string }): void {
        this.button({ parent, text, className: `up-link-row${action.href ? " up-link-row--external" : ""}`, ...action });
    }

    /* -------------------------------- overview -------------------------------- */

    private loadOverview(page: HTMLElement): void {
        this.pageHead(page, t("settings.main.overview"));
        const padlock = modStorage.padlock;
        const status = this.section({ parent: page });
        this.value(status, t("settings.main.worn_padlocks"), String(Object.keys(padlock.locks ?? {}).length));
        this.value(status, t("settings.main.padlocks_status"), padlock.enabled ? t("common.on") : t("common.off"));
        this.value(status, t("settings.padlock.strict_title"), padlock.strict ? t("common.on") : t("common.off"));
        this.value(status, t("settings.profiles.name"), String(padlock.profiles?.length ?? 0));

        const display = this.section({ parent: page, title: t("settings.main.display") });
        this.toggle({
            parent: display,
            label: t("settings.main.show_room_indicator"),
            checked: modStorage.misc.showRoomIndicator ?? true,
            onChange: (checked) => {
                modStorage.misc.showRoomIndicator = checked;
            }
        });

        const links = this.section({ parent: page, title: t("settings.main.links") });
        this.link(links, t("settings.main.changelog"), { onClick: showChangelog });
        if (MOD_REPOSITORY_URL) {
            this.link(links, t("settings.main.source_code"), { href: MOD_REPOSITORY_URL });
            this.link(links, t("settings.main.report_bug"), { href: `${MOD_REPOSITORY_URL}/issues` });
        }
    }

    /* --------------------------------- padlock -------------------------------- */

    private loadPadlock(page: HTMLElement): void {
        this.pageHead(page, t("settings.padlock.name"), t("settings.padlock.description"));

        const access = this.section({ parent: page, title: t("settings.padlock.access_title") });
        this.toggle({
            parent: access,
            label: t("settings.enabled"),
            // Says why the switch is greyed out, right where it is.
            description: wearsPadlocks() ? t("settings.padlock.locked_while_worn") : t("settings.padlock.enabled_description"),
            checked: () => !!modStorage.padlock.enabled,
            disabled: () => wearsPadlocks(),
            onChange: (checked) => {
                if (wearsPadlocks()) return;
                modStorage.padlock.enabled = checked;
            }
        });
        this.segmented({
            parent: this.row({ parent: access, label: t("settings.padlock.minimum_role_to_put_padlock") }),
            menu: true,
            label: t("settings.padlock.minimum_role_to_put_padlock"),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: modStorage.padlock.putMinimumRole ?? PutRole.PUBLIC,
            onChange: (value) => {
                modStorage.padlock.putMinimumRole = value;
            }
        });

        const strict = this.section({ parent: page, description: t("settings.padlock.strict_description") });
        const slot = this.row({
            parent: strict,
            label: t("settings.padlock.strict_title"),
            description: modStorage.padlock.strict && wearsPadlocks() ? t("settings.padlock.strict_tooltip") : undefined
        });
        if (modStorage.padlock.strict) {
            this.button({
                parent: slot,
                text: t("settings.padlock.strict_disable"),
                disabled: () => wearsPadlocks(),
                onClick: () => {
                    if (wearsPadlocks()) return;
                    modStorage.padlock.strict = false;
                    saveStorage();
                    this.reloadPage();
                }
            });
        } else {
            this.button({
                parent: slot,
                text: t("settings.padlock.strict_enable"),
                onClick: async () => {
                    if (!(await confirmDialog(t("dialogs.confirm_strict_mode")))) return;
                    enableStrictMode();
                    this.reloadPage();
                }
            });
        }
        this.container({ parent: page, className: "up-footnote" }).append(el("p", "up-text up-text--small", t("settings.padlock.escape_tip")));
    }

    /** Rebuilds the open page (after a change that alters its layout). */
    private reloadPage(): void {
        this.unload();
        this.load();
    }

    /* -------------------------------- profiles -------------------------------- */

    private profileSummary(profile: PadlockProfile): string {
        const parts: string[] = [];
        if (profile.baseLock) parts.push(baseLockLabel(profile.baseLock));
        if (profile.minimumRole) parts.push(roleLabel(profile.minimumRole));
        const members = profile.memberNumbers?.length ?? 0;
        if (members === 1) parts.push(t("settings.profiles.member_count_one"));
        else if (members > 1) parts.push(t("settings.profiles.member_count", { count: members }));
        if (profile.combination?.value) {
            parts.push(profile.combination.type === "pin" ? t("settings.padlock_editor.pin_placeholder") : t("settings.padlock_editor.password_placeholder"));
        }
        if (profile.unlockTime) parts.push(formatDateTime(profile.unlockTime));
        return parts.join(" · ");
    }

    private loadProfiles(page: HTMLElement): void {
        this.pageHead(page, t("settings.profiles.name"), t("settings.profiles.description"));
        const profiles = modStorage.padlock.profiles ?? [];
        const list = this.section({ parent: page });
        if (profiles.length === 0) {
            this.text({ parent: list, text: t("settings.profiles.profiles_empty"), tone: "muted", align: "center", className: "up-placeholder" });
            return;
        }
        for (const profile of profiles) {
            const slot = this.row({ parent: list, label: profile.name, description: this.profileSummary(profile) });
            this.button({
                parent: slot, text: t("settings.profiles.edit"),
                onClick: () => this.open(new PadlockEditorScreen({ mode: "profile", profile }))
            });
            this.button({
                parent: slot, icon: icon(faTrashCan), variant: "ghost", className: "up-button--destructive",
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
        const access = this.section({ parent: page });
        this.toggle({
            parent: access,
            label: t("settings.enabled"),
            description: t("settings.remote_control.enabled_description"),
            checked: !!modStorage.remoteControl.enabled,
            onChange: (checked) => {
                modStorage.remoteControl.enabled = checked;
            }
        });
        // The other options only matter while remote control is on.
        const off = () => !modStorage.remoteControl.enabled;
        this.toggle({
            parent: access,
            label: t("settings.remote_control.notify_others"),
            description: t("settings.remote_control.notify_others_description"),
            checked: modStorage.remoteControl.notifyOthers ?? true,
            disabled: off,
            onChange: (checked) => {
                modStorage.remoteControl.notifyOthers = checked;
            }
        });
        this.segmented({
            parent: this.row({ parent: access, label: t("settings.remote_control.minimum_role_to_connect_remotely") }),
            menu: true,
            label: t("settings.remote_control.minimum_role_to_connect_remotely"),
            items: REMOTE_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: modStorage.remoteControl.connectMinimumRole ?? RemoteRole.FRIEND,
            isDisabled: off,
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
