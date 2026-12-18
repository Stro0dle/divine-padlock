import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { faBookmark, faCopy, faGauge, faLock, faPen, faShieldHalved, faTowerBroadcast, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { icon } from "@/sdk/ui/icons";
import { MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { showChangelog } from "@/changelog";
import { PUT_ROLES, PutRole, REMOTE_ROLES, RemoteRole } from "@/core/roles";
import { ABSENCE_DAYS, absenceEndsAt } from "@/core/ownerAbsence";
import { canChangeStrictLockOption, strictMinimumEndsAt } from "@/core/strict";
import type { PadlockProfile } from "@/core/types";
import { disablePlayerStrict, enablePlayerStrict, makePlayerStrictPermanent, playerCanMakeStrictPermanent, playerStrictBlock } from "@/features/padlock/strict";
import { isLanguage, LANGUAGES, t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { closeModal } from "@/sdk/ui/modal";
import { closeScreens, el, Screen, TINT } from "@/sdk/ui/screen";
import { toasts } from "@/sdk/ui/toasts";
import { findCharacter, nickname } from "@/sdk/characters";
import { modStorage, saveStorage } from "@/storage";
import { baseLockLabel, formatDateTime, roleLabel } from "@/ui/labels";
import { renderMemberNumbersEditor, type MemberNumbersEditor } from "@/ui/components/memberNumbersEditor";
import { askProfileName, duplicateProfile, playerProfiles, profilesFull, renameProfile } from "@/ui/profiles";
import { PadlockEditorScreen } from "./PadlockEditorScreen";
import { playerRemoteLocked } from "@/features/remoteControl/ownerLock";
import { playerCollarLocked, proposeCollarLock } from "@/features/padlock/collarLock";
import { ownerAbsent } from "@/features/padlock/ownerAbsence";
import { playerSettingsLocked } from "@/features/padlock/ownerSettings";
import { deafenedUnderPadlock, gaggedUnderPadlock } from "@/features/padlock/antiCheat";
import { BLOCK_FLAGS, blockedByOther, DEFAULT_ANTI_DEAF_ROLE, setBlock, type BlockKind } from "@/core/antiDeaf";

const wearsPadlocks = () => Object.keys(modStorage.padlock.locks ?? {}).length > 0;

const tp = (key: string, params?: Record<string, string | number>) => t(`settings.padlock.${key}`, params);
const tx = (key: string) => t(`settings.padlock_editor.${key}`);

function absenceNote(): string {
    const padlock = modStorage.padlock;
    if (ownerAbsent()) return t("owner_absence.lifted", { days: ABSENCE_DAYS });
    const end = absenceEndsAt(padlock);
    return end === null ? "" : t("owner_absence.until", { date: formatDateTime(end) });
}

function memberLabel(member: number | undefined): string {
    const character = findCharacter(member);
    return character ? `${nickname(character)} (${member})` : `#${member}`;
}

function strictValue(): string {
    const padlock = modStorage.padlock;
    if (!padlock.strict) return t("common.off");
    return padlock.strictPermanent ? tp("strict_permanent_short") : t("common.on");
}

function strictStatus(): string {
    const padlock = modStorage.padlock;
    switch (playerStrictBlock()) {
        case "permanent": return tp("strict_status_permanent");
        case "forced": return tp("strict_status_forced", { name: memberLabel(padlock.strictBy) });
        case "locked": return tp("strict_status_locked", { name: memberLabel(padlock.strictLockedBy) });
        case "minimum": return tp("strict_status_minimum", { date: formatDateTime(strictMinimumEndsAt(padlock)!) });
        case "worn": return tp("strict_tooltip");
        default: return tp("strict_status_free");
    }
}

function keptLabel(member: number | undefined, name?: string): string {
    return findCharacter(member) || !name ? memberLabel(member) : `${name} (${member})`;
}

const settingsLockedByLabel = () => keptLabel(modStorage.padlock.settingsLockedBy, modStorage.padlock.settingsLockedByName);
const settingsLockedBy = () => t("owner_settings.wearer_locked", { name: settingsLockedByLabel() });
const remoteLockedByLabel = () => keptLabel(modStorage.remoteControl.lockedBy, modStorage.remoteControl.lockedByName);
const remoteLockedBy = () => tp("strict_status_locked", { name: remoteLockedByLabel() });

let lastPage = 0;

export class MainScreen extends Screen {
    public get title(): string {
        return MOD_NAME;
    }

    protected override get brandImage(): string {
        return PADLOCK_IMAGE;
    }

    protected override get subtitle(): string {
        return `${t("settings.main.subtitle")} · v${MOD_VERSION}`;
    }

    private remoteMembers: MemberNumbersEditor | null = null;

    protected override onLoad(): void {
        this.nav({
            initial: lastPage,
            onSelect: (index) => {
                lastPage = index;
            },
            items: [
                { label: t("settings.main.overview"), icon: icon(faGauge), tint: TINT.gray, load: (page) => this.loadOverview(page) },
                { label: t("settings.padlock.name"), icon: icon(faLock), tint: TINT.bronze, load: (page) => this.loadPadlock(page) },
                { label: tp("strict_title"), icon: icon(faShieldHalved), tint: TINT.red, load: (page) => this.loadStrict(page) },
                { label: t("settings.profiles.name"), icon: icon(faBookmark), tint: TINT.purple, load: (page) => this.loadProfiles(page) },
                {
                    label: t("settings.remote_control.name"), icon: icon(faTowerBroadcast), tint: TINT.blue,
                    load: (page) => this.loadRemoteControl(page),
                    unload: () => {
                        this.remoteMembers?.commitPending();
                        this.remoteMembers = null;
                    }
                }
            ]
        });
    }

    private value(parent: HTMLElement, label: string, value: string): void {
        this.row({ parent, label }).append(el("span", "up-form-row__value", value));
    }

    private link(parent: HTMLElement, text: string, action: { onClick?: () => void; href?: string }): void {
        this.button({ parent, text, className: `up-link-row${action.href ? " up-link-row--external" : ""}`, ...action });
    }

    private loadOverview(page: HTMLElement): void {
        this.pageHead(page, t("settings.main.overview"));
        const padlock = modStorage.padlock;
        const status = this.section({ parent: page });
        this.value(status, t("settings.main.worn_padlocks"), String(Object.keys(padlock.locks ?? {}).length));
        this.value(status, t("settings.main.padlocks_status"), padlock.enabled ? t("common.on") : t("common.off"));
        this.value(status, t("settings.padlock.strict_title"), strictValue());
        this.value(status, t("settings.profiles.name"), String(padlock.profiles?.length ?? 0));

        const display = this.section({ parent: page, title: t("settings.main.display") });
        const AUTO = "auto";
        this.segmented({
            parent: this.row({ parent: display, label: t("settings.main.language") }),
            menu: true,
            label: t("settings.main.language"),
            items: [
                { label: t("settings.main.language_auto"), value: AUTO },
                ...LANGUAGES.map((language) => ({ label: language.name, value: language.code }))
            ],
            value: isLanguage(modStorage.misc.language) ? modStorage.misc.language : AUTO,
            onChange: (value) => {
                if (value === AUTO) delete modStorage.misc.language;
                else modStorage.misc.language = value;
                this.reloadPage();
                saveStorage();
            }
        });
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

    private loadPadlock(page: HTMLElement): void {
        this.pageHead(page, t("settings.padlock.name"), t("settings.padlock.description"));

        const access = this.section({ parent: page, title: t("settings.padlock.access_title") });
        this.toggle({
            parent: access,
            label: t("settings.enabled"),
            description: playerSettingsLocked() ? settingsLockedBy() : modStorage.padlock.strict ? t("settings.padlock.locked_strict")
                : wearsPadlocks() ? t("settings.padlock.locked_while_worn") : t("settings.padlock.enabled_description"),
            checked: () => !!modStorage.padlock.enabled,
            disabled: () => wearsPadlocks() || !!modStorage.padlock.strict || playerSettingsLocked(),
            onChange: (checked) => {
                if (wearsPadlocks() || modStorage.padlock.strict || playerSettingsLocked()) return;
                modStorage.padlock.enabled = checked;
            }
        });
        this.segmented({
            parent: this.row({ parent: access, label: t("settings.padlock.minimum_role_to_put_padlock") }),
            menu: true,
            label: t("settings.padlock.minimum_role_to_put_padlock"),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: () => modStorage.padlock.putMinimumRole ?? PutRole.PUBLIC,
            isDisabled: playerSettingsLocked,
            onChange: (value) => {
                if (playerSettingsLocked()) return;
                modStorage.padlock.putMinimumRole = value;
            }
        });

        this.value(this.section({ parent: page, title: t("owner_settings.title") }), tx("strict_locker"),
            modStorage.padlock.settingsLockedBy !== undefined ? settingsLockedByLabel() : "—");

        this.restriction(page, "garble", "anti_garble", "antiGarbleRole", gaggedUnderPadlock);
        this.restriction(page, "deaf", "anti_deaf", "antiDeafRole", deafenedUnderPadlock, (section) => {
            if (modStorage.padlock.antiDeafOff) this.blockToggle(section, "deafOoc", "deaf_ooc", deafenedUnderPadlock);
        });
        this.restriction(page, "bcx", "block_bcx", "bcxRole", () => false);
    }

    private blockToggle(section: HTMLElement, kind: BlockKind, texts: string, binds: () => boolean): void {
        const padlock = modStorage.padlock;
        const flag = BLOCK_FLAGS[kind];
        const by = () => blockedByOther(padlock, kind, Player.MemberNumber ?? -1);
        const locked = () => playerSettingsLocked() || (!!padlock[flag] && (binds() || !!by()));
        const blocker = by();
        this.toggle({
            parent: section,
            label: t(`${texts}.block`),
            description: playerSettingsLocked() ? settingsLockedBy()
                : blocker ? tp("strict_status_locked", { name: keptLabel(blocker.member, blocker.name) }) : t(`${texts}.description`),
            checked: () => !!padlock[flag],
            disabled: locked,
            onChange: (checked) => {
                if (locked()) return;
                setBlock(padlock, kind, checked);
                saveStorage();
                if (kind === "deaf") this.reloadPage();
            }
        });
    }

    private restriction(page: HTMLElement, kind: BlockKind, texts: string, role: "antiGarbleRole" | "antiDeafRole" | "bcxRole", binds: () => boolean, extra?: (section: HTMLElement) => void): void {
        const padlock = modStorage.padlock;
        const flag = BLOCK_FLAGS[kind];
        const roleLocked = () => playerSettingsLocked() || !!padlock[flag];
        const section = this.section({ parent: page, title: t(`${texts}.title`) });
        this.blockToggle(section, kind, texts, binds);
        extra?.(section);
        this.segmented({
            parent: this.row({ parent: section, label: t("anti_deaf.role") }),
            menu: true,
            label: t("anti_deaf.role"),
            items: PUT_ROLES.map((value) => ({ label: roleLabel(value), value })),
            value: () => padlock[role] ?? DEFAULT_ANTI_DEAF_ROLE,
            isDisabled: roleLocked,
            onChange: (value) => {
                if (roleLocked()) return;
                padlock[role] = value;
                saveStorage();
            }
        });
    }

    private loadStrict(page: HTMLElement): void {
        const padlock = modStorage.padlock;
        this.pageHead(page, tp("strict_title"), tp("strict_description"));
        const status = this.section({ parent: page });
        this.value(status, tp("strict_title"), strictValue());
        if (padlock.strict) {
            if (padlock.strictBy !== undefined) this.value(status, tx("strict_by"), keptLabel(padlock.strictBy, padlock.strictByName));
            if (typeof padlock.strictSince === "number") this.value(status, tx("strict_since"), formatDateTime(padlock.strictSince));
            const minimum = strictMinimumEndsAt(padlock);
            if (minimum !== null && !padlock.strictPermanent) this.value(status, tx("strict_minimum"), formatDateTime(minimum));
            if (!padlock.strictPermanent) {
                this.value(status, tx("strict_locker"), padlock.strictLockedBy !== undefined ? keptLabel(padlock.strictLockedBy, padlock.strictLockedByName) : "—");
            }
            const block = playerStrictBlock();
            const note = absenceNote();
            if (note && (padlock.strictPermanent || block === "forced" || block === "locked" || ownerAbsent())) this.value(status, t("owner_absence.title"), note);
        }

        this.strictSection(page);
        this.collarLockSection(page);
    }

    private collarLockSection(page: HTMLElement): void {
        const padlock = modStorage.padlock;
        const owner = Player.IsOwned() === "online" && Player.IsFullyOwned() ? Player.Ownership?.MemberNumber : undefined;
        const ownerHere = () => owner !== undefined && !!findCharacter(owner)?.UltimatePadlock;
        const locked = playerCollarLocked();
        const lockedTo = padlock.collarLockedTo;
        const name = keptLabel(lockedTo, padlock.collarLockedToName);
        const notes = [lockedTo !== undefined ? t("collar_lock.status_on", { name }) : "", lockedTo !== undefined ? absenceNote() : "",
            ownerHere() ? "" : t("collar_lock.needs_owner")].filter(Boolean);

        const section = this.section({ parent: page, title: t("collar_lock.title"), description: t("collar_lock.description") });
        const row = this.row({ parent: section, label: t("collar_lock.title"), description: notes.join(" ") || undefined });
        let sent = false;
        this.button({
            parent: row,
            text: t(locked ? "collar_lock.ask_off" : "collar_lock.ask_on"),
            disabled: () => sent || !ownerHere(),
            onClick: async () => {
                if (sent || owner === undefined || !ownerHere()) return;
                sent = true;
                const done = await proposeCollarLock(owner, !locked);
                sent = false;
                if (done) this.reloadPage();
            }
        });
    }

    private strictSection(page: HTMLElement): void {
        const padlock = modStorage.padlock;
        const section = this.section({ parent: page });
        const slot = this.row({ parent: section, label: tp("strict_title"), description: padlock.strict ? strictStatus() : undefined });
        if (!padlock.strictPermanent || ownerAbsent()) {
            if (padlock.strict) this.strictOnControls(section, slot);
            else this.strictEnableButton(slot);
            this.strictOption(section, "allowStrictLock", tp("strict_allow_lock"), tp("strict_allow_lock_description"));
        }
        this.strictOption(section, "remoteUndoOff", tp("strict_remote_undo"), undefined, true);
    }

    private strictOption(section: HTMLElement, key: "allowStrictLock" | "remoteUndoOff", label: string, description?: string, inverted = false): void {
        this.toggle({
            parent: section,
            label,
            description,
            checked: () => !!modStorage.padlock[key] !== inverted,
            disabled: () => !canChangeStrictLockOption(modStorage.padlock) || playerSettingsLocked(),
            onChange: (checked) => {
                if (!canChangeStrictLockOption(modStorage.padlock) || playerSettingsLocked()) return;
                if (checked !== inverted) modStorage.padlock[key] = true;
                else delete modStorage.padlock[key];
                saveStorage();
            }
        });
    }

    private strictEnableButton(slot: HTMLElement): void {
        this.button({
            parent: slot,
            text: tp("strict_enable"),
            onClick: async () => {
                if (!(await confirmDialog(t("dialogs.confirm_strict_mode")))) return;
                if (!enablePlayerStrict()) toasts.error({ message: tp("strict_no_server_time"), duration: 6000 });
                this.reloadPage();
            }
        });
    }

    private strictOnControls(section: HTMLElement, slot: HTMLElement): void {
        this.button({
            parent: slot,
            text: tp("strict_disable"),
            disabled: () => playerStrictBlock() !== null,
            onClick: () => {
                if (disablePlayerStrict()) this.reloadPage();
            }
        });
        const permanent = this.row({ parent: section, label: tp("strict_permanent_title"), description: tp("strict_permanent_description") });
        this.button({
            parent: permanent,
            text: tp("strict_permanent_button"),
            variant: "danger",
            disabled: () => !playerCanMakeStrictPermanent(),
            onClick: async () => {
                if (!(await confirmDialog(t("dialogs.confirm_strict_permanent"), { ok: tp("strict_permanent_button") }))) return;
                if (makePlayerStrictPermanent()) this.reloadPage();
            }
        });
    }

    private reloadPage(): void {
        this.unload();
        this.load();
    }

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
        const profiles = playerProfiles();
        const list = this.section({ parent: page });
        if (profiles.length === 0) {
            this.text({ parent: list, text: t("settings.profiles.profiles_empty"), tone: "muted", align: "center", className: "up-placeholder" });
        }
        for (const profile of profiles) {
            const slot = this.row({ parent: list, label: profile.name, description: this.profileSummary(profile) });
            this.button({
                parent: slot, text: t("settings.profiles.edit"),
                onClick: () => this.open(new PadlockEditorScreen({ mode: "profile", profile }))
            });
            this.button({
                parent: slot, icon: icon(faPen), variant: "ghost",
                tooltip: { text: t("settings.profiles.rename"), side: "left" },
                onClick: async () => {
                    if (await renameProfile(profile)) this.reloadPage();
                }
            });
            this.button({
                parent: slot, icon: icon(faCopy), variant: "ghost",
                tooltip: { text: t("settings.profiles.duplicate"), side: "left" },
                onClick: () => {
                    if (duplicateProfile(profile)) this.reloadPage();
                }
            });
            this.button({
                parent: slot, icon: icon(faTrashCan), variant: "ghost", className: "up-button--destructive",
                tooltip: { text: t("common.delete"), side: "left" },
                onClick: async () => {
                    if (!(await confirmDialog(t("dialogs.confirm_config_deleting")))) return;
                    modStorage.padlock.profiles = playerProfiles().filter((p) => p.name !== profile.name);
                    saveStorage();
                    this.reloadPage();
                }
            });
        }
        this.link(this.section({ parent: page }), t("settings.profiles.new_profile"), {
            onClick: async () => {
                if (profilesFull()) return;
                const name = await askProfileName();
                if (name) this.open(new PadlockEditorScreen({ mode: "profile", profile: { name } }));
            }
        });
    }

    private loadRemoteControl(page: HTMLElement): void {
        this.pageHead(page, t("settings.remote_control.name"), t("settings.remote_control.description"));
        this.value(this.section({ parent: page }), tx("strict_locker"), modStorage.remoteControl.lockedBy !== undefined ? remoteLockedByLabel() : "—");
        const access = this.section({ parent: page });
        this.toggle({
            parent: access,
            label: t("settings.enabled"),
            description: playerRemoteLocked() ? remoteLockedBy() : t("settings.remote_control.enabled_description"),
            checked: () => !!modStorage.remoteControl.enabled,
            disabled: playerRemoteLocked,
            onChange: (checked) => {
                if (playerRemoteLocked()) return;
                modStorage.remoteControl.enabled = checked;
            }
        });
        const off = () => !modStorage.remoteControl.enabled;
        this.toggle({
            parent: access,
            label: t("settings.remote_control.notify_others"),
            description: playerSettingsLocked() ? settingsLockedBy() : t("settings.remote_control.notify_others_description"),
            checked: () => modStorage.remoteControl.notifyOthers ?? true,
            disabled: () => off() || playerSettingsLocked(),
            onChange: (checked) => {
                if (playerSettingsLocked()) return;
                modStorage.remoteControl.notifyOthers = checked;
            }
        });
        this.segmented({
            parent: this.row({ parent: access, label: t("settings.remote_control.minimum_role_to_connect_remotely") }),
            menu: true,
            label: t("settings.remote_control.minimum_role_to_connect_remotely"),
            items: REMOTE_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: modStorage.remoteControl.connectMinimumRole ?? RemoteRole.FRIEND,
            isDisabled: () => off() || playerRemoteLocked(),
            onChange: (value) => {
                if (playerRemoteLocked()) return;
                modStorage.remoteControl.connectMinimumRole = value;
            }
        });
        const members = this.section({
            parent: page,
            title: t("settings.remote_control.member_numbers"),
            description: t("settings.remote_control.member_numbers_description")
        });
        this.remoteMembers = renderMemberNumbersEditor(this.container({ parent: members }), {
            getNumbers: () => modStorage.remoteControl.memberNumbers ?? [],
            setNumbers: (numbers) => {
                modStorage.remoteControl.memberNumbers = numbers;
            },
            disabled: playerRemoteLocked(),
            disabledReason: playerRemoteLocked() ? remoteLockedBy() : ""
        });
    }

    public override exit(): void {
        this.remoteMembers?.commitPending();
        closeModal();
        saveStorage();
        closeScreens();
        void PreferenceSubscreenExtensionsClear();
    }
}
