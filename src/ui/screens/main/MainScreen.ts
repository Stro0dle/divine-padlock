import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { faCopy, faPen, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { icon } from "@/sdk/ui/icons";
import { MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { showChangelog } from "@/ui/components/changelogWindow";
import { availableVersion } from "@/updateNotice";
import { PUT_ROLES, PutRole, REMOTE_ROLES, RemoteRole } from "@/core/roles";
import type { PadlockProfile } from "@/core/types";
import { isLanguage, LANGUAGES, t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { closeModal } from "@/sdk/ui/modal";
import { closeScreens } from "@/sdk/ui/host";
import { modStorage, saveStorage } from "@/storage";
import { toasts } from "@/sdk/ui/toasts";
import { baseLockLabel, formatDateTime, interactionLevels, memberLabel, roleLabel, strictLabel } from "@/ui/components/labels";
import { renderMemberNumbersEditor, type MemberNumbersEditor } from "@/ui/components/memberNumbersEditor";
import { askProfileName, duplicateProfile, playerProfiles, profilesFull, renameProfile } from "@/ui/components/profiles";
import { PadlockEditorScreen } from "../padlockEditor/PadlockEditorScreen";
import { askErase, cancelErase, eraseData, playerEraseDays, playerEraseStep } from "@/features/padlock/eraseData";
import { ERASE_WINDOW_MS } from "@/core/eraseDelay";
import { setAllowedInteractions } from "@/features/allowedInteractions";
import { fullyBlind } from "@/features/padlock/integration/hideFriends";
import { playerRemoteLocked } from "@/features/remoteControl/ownerLock";
import { playerCanLockInteractions, playerInteractionsLocked } from "@/features/padlock/strict/interactionsLock";
import { playerSettingsLocked } from "@/features/padlock/strict/ownerSettings";
import { deafenedUnderPadlock, gaggedUnderPadlock, selfRemovalBlocked } from "@/features/padlock/antiCheat/senseGuards";
import { playerSlotsLocked, setPlayerSlots } from "@/features/padlock/strict/slotLock";
import { BLOCK_FLAGS, blockedByOther, DEFAULT_ANTI_DEAF_ROLE, setBlock, type BlockKind } from "@/core/antiDeaf";
import { wearsPadlocks, tp, tx, settingsLockedByLabel, settingsLockedBy, remoteLockedByLabel, remoteLockedBy } from "./shared";
import { StrictPage } from "./StrictPage";


type BlockRole = "antiGarbleRole" | "antiDeafRole" | "bcxRole" | "changesRole" | "hideFriendsRole" | "interactionsRole";

export class MainScreen extends StrictPage {
    public get title(): string {
        return MOD_NAME;
    }

    protected override get brandImage(): string {
        return PADLOCK_IMAGE;
    }

    protected override get subtitle(): string {
        return `${t("settings.main.subtitle")} · v${MOD_VERSION}`;
    }

    private padlockMembers: MemberNumbersEditor[] = [];
    private remoteMembers: MemberNumbersEditor | null = null;
    private page = 0;

    protected override onLoad(): void {
        this.nav({
            initial: this.page,
            onSelect: (index) => {
                this.page = index;
            },
            items: [
                { label: t("settings.main.overview"), load: (page) => this.loadOverview(page) },
                {
                    label: t("settings.padlock.name"),
                    load: (page) => this.loadPadlock(page),
                    unload: () => this.commitMembers()
                },
                { label: t("lock_slots.name"), load: (page) => this.loadSlotsPage(page), run: () => this.drawStage(), unload: () => this.commitMembers() },
                { label: tp("strict_title"), load: (page) => this.loadStrict(page) },
                { label: t("settings.profiles.name"), load: (page) => this.loadProfiles(page) },
                {
                    label: t("settings.remote_control.name"),
                    load: (page) => this.loadRemoteControl(page),
                    unload: () => {
                        this.remoteMembers?.commitPending();
                        this.remoteMembers = null;
                    }
                }
            ]
        });
    }

    private loadOverview(page: HTMLElement): void {
        this.pageHead(t("settings.main.overview"));
        const padlock = modStorage.padlock;
        const status = this.section({ parent: page });
        const update = availableVersion();
        if (update) this.value(status, t("settings.main.new_version"), update);
        this.value(status, t("settings.main.worn_padlocks"), String(Object.keys(padlock.locks ?? {}).length));
        this.value(status, t("settings.main.padlocks_status"), padlock.enabled ? t("common.on") : t("common.off"));
        this.value(status, t("settings.padlock.strict_title"), strictLabel(modStorage.padlock));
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
                this.reload();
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

        this.eraseRow(this.section({ parent: page, title: t("settings.main.data") }));
    }

    private eraseRow(section: HTMLElement): void {
        const step = playerEraseStep();
        if (step === "never") {
            this.row({ parent: section, label: t("settings.main.erase"), description: t("settings.main.erase_never") });
            return;
        }
        const eraseAt = modStorage.padlock.eraseAt ?? 0;
        const steps = {
            free: { description: t("settings.main.erase_description"), text: t("settings.main.erase_ok"), onClick: () => this.confirmErase() },
            ask: { description: t("settings.main.erase_wait", { days: playerEraseDays() }), text: t("settings.main.erase_ask"), onClick: () => this.confirmAskErase() },
            waiting: { description: t("settings.main.erase_waiting", { date: formatDateTime(eraseAt) }), text: t("common.cancel"), onClick: () => this.stopErase() },
            ready: { description: t("settings.main.erase_ready", { date: formatDateTime(eraseAt + ERASE_WINDOW_MS) }), text: t("settings.main.erase_ok"), onClick: () => this.confirmErase() }
        };
        const { description, text, onClick } = steps[step];
        const row = this.row({ parent: section, label: t("settings.main.erase"), description });
        this.button({ parent: row, text, variant: step === "waiting" ? undefined : "danger", onClick: () => void onClick() });
    }

    private stopErase(): void {
        cancelErase();
        this.reload();
    }

    private async confirmAskErase(): Promise<void> {
        const text = t("settings.main.erase_ask_confirm", { days: playerEraseDays() });
        if (!(await confirmDialog(text, { title: t("settings.main.erase"), ok: t("settings.main.erase_ask") }))) return;
        askErase();
        this.reload();
    }

    private async confirmErase(): Promise<void> {
        const text = t("settings.main.erase_confirm") + (wearsPadlocks() ? ` ${t("settings.main.erase_opens")}` : "");
        const confirmed = await confirmDialog(text, { title: t("settings.main.erase"), ok: t("settings.main.erase_ok") });
        if (!confirmed) return;
        if (!eraseData()) return this.reload();
        toasts.success({ message: t("settings.main.erase_done"), duration: 10_000 });
        closeScreens();
    }

    private loadPadlock(page: HTMLElement): void {
        this.pageHead(t("settings.padlock.name"), t("settings.padlock.description"));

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

        this.restriction(page, "interactions", "lock_interactions", "interactionsRole", wearsPadlocks, (section) => this.interactionLevel(section));
        this.restriction(page, "garble", "anti_garble", "antiGarbleRole", gaggedUnderPadlock);
        this.restriction(page, "deaf", "anti_deaf", "antiDeafRole", deafenedUnderPadlock, (section) => {
            if (modStorage.padlock.antiDeafOff) this.blockToggle(section, "deafOoc", "deaf_ooc", deafenedUnderPadlock);
        });
        this.restriction(page, "bcx", "block_bcx", "bcxRole", () => false);
        this.restriction(page, "removal", "block_item_removal", "changesRole", selfRemovalBlocked,
            (section) => {
                this.blockToggle(section, "cloth", "block_cloth_changes", wearsPadlocks);
                this.roleMenu(section, t("block_cloth_changes.who"), "clothesRole", PutRole.PUBLIC, () => playerSettingsLocked() || !!modStorage.padlock.clothChangesOff);
            });
        this.restriction(page, "friends", "hide_friends", "hideFriendsRole", fullyBlind, (section) => {
            this.memberList(section, t("hide_friends.exceptions"), "visibleFriends", () => playerSettingsLocked() || !!modStorage.padlock.hideFriends);
        });
    }

    private slotsNote(): string | undefined {
        if (playerSettingsLocked()) return settingsLockedBy();
        const by = modStorage.padlock.slotLock?.by;
        if (by && by.member !== Player.MemberNumber) return tp("strict_status_locked", { name: memberLabel(by.member, by.name) });
        return playerSlotsLocked() ? t("settings.padlock.locked_while_worn") : undefined;
    }

    private loadSlotsPage(page: HTMLElement): void {
        const side = this.loadSlots(page, {
            target: Player,
            groups: modStorage.padlock.slotLock?.groups ?? [],
            note: this.slotsNote(),
            locked: playerSlotsLocked,
            save: (groups) => {
                setPlayerSlots(groups);
                this.reload();
            }
        });
        const access = this.section({ parent: side });
        this.roleMenu(access, t("lock_slots.who"), "slotsRole", DEFAULT_ANTI_DEAF_ROLE, playerSlotsLocked);
        this.memberList(access, t("lock_slots.members"), "slotsMembers", playerSlotsLocked);
    }

    private commitMembers(): void {
        for (const list of this.padlockMembers) list.commitPending();
        this.padlockMembers = [];
    }

    private interactionLevel(section: HTMLElement): void {
        this.segmented({
            parent: this.row({ parent: section, label: t("settings.allowed_interactions.name"), description: t("settings.allowed_interactions.description") }),
            menu: true,
            label: t("settings.allowed_interactions.name"),
            items: interactionLevels(),
            value: () => Player.AllowedInteractions,
            isDisabled: playerInteractionsLocked,
            onChange: (level) => {
                if (playerInteractionsLocked()) return;
                setAllowedInteractions(level);
                this.reload();
            }
        });
    }

    private memberList(section: HTMLElement, label: string, key: "visibleFriends" | "slotsMembers", locked: () => boolean): void {
        const { padlock } = modStorage;
        this.text({ parent: section, text: label });
        this.padlockMembers.push(renderMemberNumbersEditor(this.container({ parent: section }), {
            getNumbers: () => padlock[key] ?? [],
            setNumbers: (numbers) => {
                if (locked()) return;
                padlock[key] = numbers;
                saveStorage();
            },
            disabled: locked(),
            disabledReason: t("hide_friends.exceptions_locked"),
            wearer: Player.MemberNumber
        }));
    }

    private blockToggle(section: HTMLElement, kind: BlockKind, texts: string, binds: () => boolean): void {
        const padlock = modStorage.padlock;
        const flag = BLOCK_FLAGS[kind];
        const by = () => blockedByOther(padlock, kind, Player.MemberNumber ?? -1);
        const nobodyLeft = () => kind === "interactions" && !padlock[flag] && !playerCanLockInteractions();
        const locked = () => playerSettingsLocked() || nobodyLeft() || (!!padlock[flag] && (binds() || !!by()));
        const blocker = by();
        this.toggle({
            parent: section,
            label: t(`${texts}.block`),
            description: playerSettingsLocked() ? settingsLockedBy()
                : nobodyLeft() ? t("lock_interactions.nobody")
                : blocker ? tp("strict_status_locked", { name: memberLabel(blocker.member, blocker.name) }) : t(`${texts}.description`),
            checked: () => !!padlock[flag],
            disabled: locked,
            onChange: (checked) => {
                if (locked()) return;
                setBlock(padlock, kind, checked);
                saveStorage();
                if (kind === "deaf" || kind === "friends") this.reload();
            }
        });
    }

    private restriction(page: HTMLElement, kind: BlockKind, texts: string, role: BlockRole, binds: () => boolean, extra?: (section: HTMLElement) => void): void {
        const padlock = modStorage.padlock;
        const roleLocked = () => playerSettingsLocked() || !!padlock[BLOCK_FLAGS[kind]] || (role === "changesRole" && (!!padlock.clothChangesOff || !!padlock.slotLock));
        const section = this.section({ parent: page, title: t(`${texts}.title`) });
        this.blockToggle(section, kind, texts, binds);
        extra?.(section);
        this.roleMenu(section, t("anti_deaf.role"), role, DEFAULT_ANTI_DEAF_ROLE, roleLocked);
    }

    private roleMenu(section: HTMLElement, label: string, role: BlockRole | "clothesRole" | "slotsRole", fallback: PutRole, locked: () => boolean): void {
        this.segmented({
            parent: this.row({ parent: section, label }),
            menu: true,
            label,
            items: PUT_ROLES.map((value) => ({ label: roleLabel(value), value })),
            value: () => modStorage.padlock[role] ?? fallback,
            isDisabled: locked,
            onChange: (value) => {
                if (locked()) return;
                modStorage.padlock[role] = value;
                saveStorage();
            }
        });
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
        this.pageHead(t("settings.profiles.name"), t("settings.profiles.description"));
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
                tooltip: t("settings.profiles.rename"),
                onClick: async () => {
                    if (await renameProfile(profile)) this.reload();
                }
            });
            this.button({
                parent: slot, icon: icon(faCopy), variant: "ghost",
                tooltip: t("settings.profiles.duplicate"),
                onClick: () => {
                    if (duplicateProfile(profile)) this.reload();
                }
            });
            this.button({
                parent: slot, icon: icon(faTrashCan), variant: "ghost", className: "up-button--destructive",
                tooltip: t("common.delete"),
                onClick: async () => {
                    if (!(await confirmDialog(t("dialogs.confirm_config_deleting")))) return;
                    modStorage.padlock.profiles = playerProfiles().filter((p) => p.name !== profile.name);
                    saveStorage();
                    this.reload();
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
        this.pageHead(t("settings.remote_control.name"), t("settings.remote_control.description"));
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
        this.commitMembers();
        this.remoteMembers?.commitPending();
        closeModal();
        saveStorage();
        closeScreens();
        void PreferenceSubscreenExtensionsClear();
    }
}
