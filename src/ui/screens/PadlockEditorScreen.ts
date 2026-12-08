/**
 * Padlock editor, used in two modes:
 * - "inspect": a worn padlock (own or another player's), opened from the item menu;
 * - "profile": a saved profile, opened from the Profiles menu.
 */
import { cloneDeep } from "lodash-es";
import { LIMITS } from "@/config";
import type { CombinationType } from "@/core/combination";
import {
    BASE_LOCKS,
    BaseLock,
    KEY_HOLDER_ROLES,
    KeyHolderRole,
    isRoleCompatibleWithBaseLock,
    minimumRoleForBaseLock
} from "@/core/roles";
import { publicConfig } from "@/core/syncGroups";
import type { PadlockConfig, PadlockProfile } from "@/core/types";
import { isStrictCombination, type PadlockUpdate } from "@/core/updates";
import type { PadlockEvent } from "@/core/eventLog";
import {
    applyPlayerUpdate,
    checkPlayerCombination,
    combinationUnlockMessage,
    syncPlayerPadlocks,
    unlockPlayerPadlock,
    validatePlayerUpdate,
    type CombinationCheck
} from "@/features/padlock/actions";
import { playerEventLog } from "@/features/padlock/eventLog";
import { returnFromInspectScreen } from "@/features/padlock/inspect";
import { fetchEventLog } from "@/features/padlock/keyholders";
import { requestCombinationCheck, sendPadlockSync, sendPadlockUpdate, sendRemovePadlock } from "@/features/padlock/network";
import {
    canSetKeyHolderRoleOn,
    canUseBaseLockOn,
    getPadlockSettings,
    hasKeyToPadlock,
    isGroupSyncedWithConfig,
    isUltimatePadlock
} from "@/features/padlock/registry";
import { t } from "@/i18n";
import { findCharacter, itemDisplayName, nickname } from "@/sdk/characters";
import { possessive, sendAction } from "@/sdk/messaging";
import { confirmDialog, promptDialog } from "@/sdk/ui/dialogs";
import { Screen, type Tab } from "@/sdk/ui/screen";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage, storageOf } from "@/storage";
import { renderMemberNumbersEditor, type MemberNumbersEditor } from "../components/memberNumbersEditor";
import { baseLockLabel, roleLabel } from "../labels";

type Group = AssetGroupItemName;

export type PadlockEditorArgs =
    | { mode: "inspect"; group: AssetItemGroup; target: Character }
    | { mode: "profile"; profile: PadlockProfile };

/** Editable padlock options (the item snapshot is not edited here). */
type EditableSettings = PadlockConfig & { owner: number };

const ZONE = {
    synced: { border: "#0066ffff", fill: "#0066ff2a" },
    canSync: { border: "#00FF7F", fill: "#99ffcc50" },
    toSync: { border: "#00C9D5", fill: "#a2faff3f" },
    limited: { border: "#ff0000ff", fill: "#ff00002a" }
} as const;

const tx = (key: string) => t(`settings.padlock_editor.${key}`);
const combinationTypeLabel = (type: CombinationType) => (type === "password" ? tx("password_placeholder") : tx("pin_placeholder"));

/** Off-screen character used to draw the syncing zones; reused between openings. */
let previewCharacter: Character | null = null;

export class PadlockEditorScreen extends Screen {
    private readonly mode: PadlockEditorArgs["mode"];
    private readonly target: Character;
    private readonly group: Group | null;
    private readonly profileName: string | null;
    private readonly settings: EditableSettings;

    private readonly unlock = { value: "", correct: false };
    private readonly lock: { type: CombinationType; value: string; changed: boolean };

    private saveButton: HTMLElement | null = null;
    private pinInputs: HTMLInputElement[] = [];
    private memberNumbersEditor: MemberNumbersEditor | null = null;

    private readonly zonesToSync = new Set<Group>();
    private selectedSyncProfile: PadlockProfile | null = null;
    private selectedSyncName: string = tx("current_config");

    constructor(args: PadlockEditorArgs) {
        super();
        this.mode = args.mode;
        if (args.mode === "inspect") {
            this.target = args.target;
            this.group = args.group.Name;
            this.profileName = null;
            const { item: _item, ...settings } = cloneDeep(getPadlockSettings(args.target, args.group.Name)!);
            this.settings = settings;
            this.lock = { type: "password", value: "", changed: false };
        } else {
            const { name, combination, ...config } = cloneDeep(args.profile);
            this.target = Player;
            this.group = null;
            this.profileName = name;
            this.settings = { ...config, owner: Player.MemberNumber };
            this.lock = { type: combination?.type ?? "password", value: combination?.value ?? "", changed: false };
        }
        this.settings.minimumRole ??= KeyHolderRole.PUBLIC;
        this.settings.memberNumbers ??= [];
        this.settings.preventCheatCommands ??= false;
        this.settings.preventCheatButtons ??= false;
        this.settings.baseLock ??= BaseLock.EXCLUSIVE;
        this.settings.note ??= "";
    }

    public get title(): string {
        return "";
    }

    private get isInspect(): boolean {
        return this.mode === "inspect" && this.group !== null;
    }

    /** The wearer uses strict mode (passwords only, cheat protections always on). */
    private get strictTarget(): boolean {
        return this.isInspect && storageOf(this.target)?.padlock.strict === true;
    }

    private get acceptsCombination(): boolean {
        return this.isInspect && !!this.settings.combination?.type;
    }

    private canEdit(): boolean {
        if (!this.isInspect) return true;
        return this.unlock.correct || hasKeyToPadlock(this.group!, Player, this.target);
    }

    /* ------------------------------ combinations ------------------------------ */

    private async verifyCombination(value: string, inputs: HTMLInputElement[]): Promise<void> {
        this.unlock.value = value;
        const result: CombinationCheck | "error" = this.target.IsPlayer()
            ? await checkPlayerCombination(Player.MemberNumber, this.group!, value)
            : await requestCombinationCheck(this.target, this.group!, value);
        this.unlock.correct = result === "ok";
        for (const input of inputs) input.style.setProperty("border-color", this.unlock.correct ? "green" : "red", "important");
        if (this.unlock.correct) {
            toasts.success({ message: t("toasts.correct_combination"), duration: 3000 });
        } else {
            toasts.error({ message: result === "blocked" ? tx("too_many_attempts") : tx("wrong_combination"), duration: 3000 });
            if (inputs.length > 1) {
                setTimeout(() => inputs.forEach((input) => (input.value = "")), 500);
                inputs[0].focus();
            }
        }
    }

    private onPinKeyDown(event: KeyboardEvent): void {
        if (this.pinInputs.length === 0) return;
        if (event.key === "Backspace") {
            const filled = [...this.pinInputs].reverse().find((input) => input.value !== "");
            if (filled) {
                filled.value = "";
                filled.focus();
            }
            event.preventDefault();
            return;
        }
        this.pinInputs.find((input) => input.value === "")?.focus();
    }

    /* --------------------------------- saving --------------------------------- */

    private buildUpdate(): PadlockUpdate {
        this.memberNumbersEditor?.commitPending();
        const s = this.settings;
        return {
            baseLock: s.baseLock,
            minimumRole: s.minimumRole,
            memberNumbers: [...(s.memberNumbers ?? [])],
            note: s.note,
            preventCheatCommands: s.preventCheatCommands,
            preventCheatButtons: s.preventCheatButtons,
            unlockTime: s.unlockTime ?? "",
            combinationToUnlock: this.unlock.value || undefined,
            combinationToLock: this.lock.changed ? { type: this.lock.type, value: this.lock.value } : undefined
        };
    }

    private async save(): Promise<void> {
        if (!this.canEdit()) return;
        if (this.strictTarget && this.lock.changed && this.lock.value !== "" && !isStrictCombination(this.lock.type, this.lock.value)) {
            toasts.error({ message: t("settings.padlock_editor.strict_password_hint", { min: LIMITS.strictPasswordMinLength }), duration: 5000 });
            return;
        }
        if (this.isInspect) {
            const update = this.buildUpdate();
            if (this.target.IsPlayer()) {
                const result = await validatePlayerUpdate(Player, update, this.group!);
                if (result.valid) {
                    await applyPlayerUpdate(this.group!, result.data, Player.MemberNumber);
                    const item = InventoryGet(Player, this.group!);
                    if (item) sendAction(`${nickname(Player)} changed the Ultimate Padlock's configuration on ${possessive(Player)} ${itemDisplayName(item)}`);
                }
            } else {
                sendPadlockUpdate(this.target, this.group!, update);
            }
        } else {
            this.memberNumbersEditor?.commitPending();
            const { owner: _owner, combination: _combination, ...config } = this.settings;
            const profile: PadlockProfile = {
                ...config,
                name: this.profileName!,
                combination: this.lock.value ? { type: this.lock.type, value: this.lock.value } : undefined
            };
            const profiles = (modStorage.padlock.profiles ??= []);
            const index = profiles.findIndex((p) => p.name === this.profileName);
            if (index === -1) profiles.push(profile);
            else profiles[index] = profile;
            saveStorage();
            toasts.success({ message: t("toasts.profile_saved"), duration: 3000 });
        }
        this.exit();
    }

    private async exportProfile(): Promise<void> {
        const name = await promptDialog(t("dialogs.name_of_profile"), { maxLength: LIMITS.profileNameMaxLength });
        if (!name) return;
        const profileName = name.slice(0, LIMITS.profileNameMaxLength);
        const profiles = (modStorage.padlock.profiles ??= []);
        const index = profiles.findIndex((p) => p.name === profileName);
        if (index !== -1 && !(await confirmDialog(t("dialogs.confirm_profile_overwriting")))) return;
        if (index === -1 && profiles.length >= LIMITS.profilesMax) return;
        // Combinations of worn padlocks are hashed: they cannot be exported.
        const { owner: _owner, combination: _combination, ...config } = cloneDeep(this.settings);
        const profile: PadlockProfile = { ...config, name: profileName };
        if (index === -1) profiles.push(profile);
        else profiles[index] = profile;
        saveStorage();
        toasts.success({ message: t("toasts.profile_saved"), duration: 3000 });
    }

    private async removeWithCombination(): Promise<void> {
        if (!this.unlock.correct) return;
        if (!(await confirmDialog(t("dialogs.confirm_padlock_removing")))) return;
        if (this.target.IsPlayer()) {
            unlockPlayerPadlock(this.group!, { kind: "unlocked_combination", by: Player.MemberNumber }, combinationUnlockMessage(Player));
        } else {
            sendRemovePadlock(this.target, this.group!, this.unlock.value);
        }
        this.exit();
    }

    /* ---------------------------------- tabs ---------------------------------- */

    private loadGeneralTab(): void {
        this.listen(window, "keydown", (event) => this.onPinKeyDown(event));

        this.text({
            text: tx("protected_from_cheats"), x: 100, y: 200, width: 500, panel: true, color: "red", padding: 2, align: "center"
        });
        this.text({ text: `${tx("member_number_on_padlock")} ${this.settings.owner}`, x: 100, y: 400, width: 800 });
        this.text({ text: tx("padlock_can_be_unlocked"), x: 100, y: 480, style: { fontWeight: "bold" } });
        this.text({ text: tx("unlock_by_key_note"), x: 140, y: 540, width: 800 });
        this.text({ text: tx("unlock_by_timer_note"), x: 140, y: 730, width: 800 });
        this.text({ text: tx("unlock_by_code_note"), x: 140, y: 830, width: 800 });

        if (this.isInspect) {
            this.button({
                icon: "Icons/Copy.png",
                anchor: "bottom-right", x: 80, y: 210, width: 90, height: 90,
                tooltip: { text: t("tooltips.export_profile"), side: "left" },
                onClick: () => void this.exportProfile()
            });
        }

        if (this.acceptsCombination) {
            this.text({ text: tx("enter_combination"), anchor: "top-right", x: 400, y: 220, width: 400 });
            if (this.settings.combination!.type === "password") {
                const input = this.input({
                    anchor: "top-right", x: 400, y: 280, width: 400, padding: 2,
                    placeholder: tx("password_placeholder"),
                    value: this.unlock.value,
                    maxLength: LIMITS.passwordMaxLength,
                    onChange: (value) => void this.verifyCombination(value, [input as HTMLInputElement])
                });
            } else {
                this.pinInputs = [];
                for (let i = 0; i < LIMITS.pinLength; i++) {
                    const input = this.input({
                        anchor: "top-right", x: 700 - i * 90, y: 320, padding: 1, width: 60, height: 80,
                        className: "up-input--pin",
                        value: this.unlock.value[i] ?? "",
                        maxLength: 1,
                        inputMode: "numeric",
                        onInput: () => {
                            if (input.value === "") return this.pinInputs[Math.max(0, i - 1)].focus();
                            if (!/^\d$/.test(input.value[0])) return void (input.value = "");
                            if (input.value.length > 1) input.value = input.value[0];
                            const empty = this.pinInputs.find((pin) => pin.value === "");
                            if (empty) empty.focus();
                            else void this.verifyCombination(this.pinInputs.map((pin) => pin.value).join(""), this.pinInputs);
                        }
                    }) as HTMLInputElement;
                    this.pinInputs.push(input);
                }
                this.onDispose(() => {
                    this.pinInputs = [];
                });
            }
            this.button({
                text: tx("remove_padlock"), anchor: "top-right", x: 400, y: 450, padding: 2,
                disabled: () => !this.unlock.correct,
                onClick: () => void this.removeWithCombination()
            });
        }

        if (this.settings.unlockTime) {
            this.text({
                text: `${tx("timer_expires_at")} ${new Date(this.settings.unlockTime).toUTCString()}`,
                x: 1200, y: 600, width: 650
            });
        }
    }

    private loadLockingTab(): void {
        const disabled = () => !this.canEdit();
        this.text({ text: tx("combination"), width: 850, x: 100, y: 220, panel: true, padding: 2, style: { fontWeight: "bold" } });

        if (this.strictTarget) this.lock.type = "password";
        const typeButton = this.button({
            text: `${tx("type_label")} ${combinationTypeLabel(this.lock.type)}`,
            width: 850, x: 100, y: 325, padding: 2,
            disabled: () => disabled() || this.strictTarget,
            onClick: () => {
                this.lock.type = this.lock.type === "password" ? "pin" : "password";
                typeButton.querySelector(".up-button__label")!.textContent = `${tx("type_label")} ${combinationTypeLabel(this.lock.type)}`;
                applyLimits();
            }
        });
        const combination = this.input({
            placeholder: tx("combination_placeholder"),
            x: 100, y: 435, width: 850, padding: 2,
            value: this.lock.value,
            disabled,
            onInput: () => {
                if (this.lock.type === "pin") combination.value = combination.value.replace(/\D/g, "");
                this.lock.value = combination.value;
                this.lock.changed = true;
            }
        });
        const applyLimits = () => {
            combination.maxLength = this.lock.type === "password" ? LIMITS.passwordMaxLength : LIMITS.pinLength;
            const minPassword = this.strictTarget ? LIMITS.strictPasswordMinLength : 1;
            combination.setAttribute("minlength", String(this.lock.type === "password" ? minPassword : LIMITS.pinLength));
        };
        if (this.strictTarget) {
            this.text({
                text: t("settings.padlock_editor.strict_password_hint", { min: LIMITS.strictPasswordMinLength }),
                x: 100, y: 640, width: 850, fontSize: 2.5, padding: 2
            });
        } else if (this.lock.type === "pin" || this.settings.combination?.type === "pin") {
            this.text({ text: tx("pin_weak_hint"), x: 100, y: 640, width: 850, fontSize: 2.5, padding: 2 });
        }
        applyLimits();
        this.button({
            text: t("common.reset"), x: 100, y: 540, padding: 2,
            disabled,
            onClick: () => {
                this.lock.value = "";
                this.lock.changed = true;
                combination.value = "";
                toasts.success({ message: t("toasts.combination_reset"), duration: 3500 });
            }
        });

        this.text({ text: tx("unlock_time"), x: 1050, y: 220, width: 850, panel: true, padding: 2, style: { fontWeight: "bold" } });
        let localValue = "";
        if (this.settings.unlockTime) {
            const date = new Date(this.settings.unlockTime);
            localValue = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
        }
        const unlockTime = this.input({
            x: 1050, y: 325, width: 850, padding: 2,
            type: "datetime-local",
            placeholder: tx("time_placeholder"),
            value: localValue,
            disabled,
            onChange: (value) => {
                this.settings.unlockTime = value ? new Date(value).toISOString() : "";
            }
        });
        this.button({
            text: t("common.reset"), x: 1050, y: 430, padding: 2,
            disabled,
            onClick: () => {
                this.settings.unlockTime = "";
                unlockTime.value = "";
                toasts.success({ message: t("toasts.timer_reset"), duration: 3500 });
            }
        });

        this.text({ text: tx("base_lock"), x: 100, y: 660, width: 850, panel: true, padding: 2, style: { fontWeight: "bold" } });
        this.stepper({
            x: 100, y: 780, width: 850, height: 80,
            index: Math.max(0, BASE_LOCKS.indexOf(this.settings.baseLock!)),
            items: BASE_LOCKS.map((lock) => ({ label: baseLockLabel(lock), value: lock })),
            onChange: (value) => {
                this.settings.baseLock = value;
                this.settings.minimumRole = minimumRoleForBaseLock(value, this.settings.minimumRole);
                if (value !== BaseLock.EXCLUSIVE) this.settings.memberNumbers = [];
            },
            isDisabled: (value) =>
                this.isInspect && (!this.canEdit() || !canUseBaseLockOn(Player, this.target, this.settings.owner, value))
        });

        this.text({
            text: tx("additional_unlock_methods"), x: 80, y: 210, width: 400, height: 265,
            anchor: "bottom-right", panel: true, padding: 2
        });
        this.text({
            text: tx("base_lock_description"), x: 510, y: 75, width: 510, height: 350, fontSize: 3,
            anchor: "bottom-right", panel: true, padding: 2
        });
    }

    private runLockingTab(): void {
        this.drawArrow({ points: [{ x: 1500, y: 540 }, { x: 800, y: 540 }] });
        this.drawArrow({ points: [{ x: 1700, y: 500 }, { x: 1700, y: 430 }] });
        this.drawArrow({ points: [{ x: 950, y: 900 }, { x: 800, y: 900 }] });
    }

    private loadKeyHoldersTab(): void {
        this.text({ text: tx("minimum_role"), x: 100, y: 200, width: 800, align: "center" });
        this.stepper({
            x: 100, y: 260, width: 800, height: 80,
            index: Math.max(0, KEY_HOLDER_ROLES.indexOf(this.settings.minimumRole!)),
            items: KEY_HOLDER_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            onChange: (value) => {
                this.settings.minimumRole = value;
            },
            isDisabled: (value) => this.isInspect && (
                !this.canEdit() ||
                !canSetKeyHolderRoleOn(Player, this.target, value) ||
                !isRoleCompatibleWithBaseLock(this.settings.baseLock ?? BaseLock.EXCLUSIVE, value)
            )
        });

        const container = this.container({ x: 100, y: 425, width: 800, height: 500 });
        this.memberNumbersEditor = renderMemberNumbersEditor(container, {
            getNumbers: () => this.settings.memberNumbers ?? [],
            setNumbers: (numbers) => {
                this.settings.memberNumbers = numbers;
            },
            disabled: !this.canEdit() || this.settings.baseLock !== BaseLock.EXCLUSIVE,
            disabledReason: tx("member_numbers_exclusive_only")
        });

        this.text({ x: 1200, y: 210, width: 700, height: 200, text: tx("minimum_role_description"), panel: true, padding: 2 });
        this.text({ x: 1000, y: 450, width: 900, height: 175, text: tx("member_numbers_description"), panel: true, padding: 2 });
    }

    private runKeyHoldersTab(): void {
        this.drawArrow({ points: [{ x: 1180, y: 350 }, { x: 1100, y: 350 }, { x: 1100, y: 280 }, { x: 925, y: 280 }] });
        this.drawArrow({ points: [{ x: 1450, y: 650 }, { x: 1450, y: 800 }, { x: 925, y: 800 }] });
    }

    private loadNoteTab(): void {
        const note = this.input({
            x: 200, y: 200, width: 1600, height: 600,
            multiline: true,
            value: this.settings.note,
            maxLength: LIMITS.noteMaxLength,
            placeholder: tx("note_placeholder"),
            disabled: () => !this.canEdit(),
            onChange: () => {
                this.settings.note = note.value.slice(0, LIMITS.noteMaxLength);
            }
        });
    }

    private loadAdvancedTab(): void {
        this.checkbox({
            label: tx("prevent_cheat_commands"), x: 100, y: 200, width: 800,
            checked: !!this.settings.preventCheatCommands || this.strictTarget,
            disabled: () => !this.canEdit() || this.strictTarget,
            onChange: (checked) => {
                this.settings.preventCheatCommands = checked;
            }
        });
        this.checkbox({
            label: tx("prevent_cheat_buttons"), x: 100, y: 300, width: 950,
            checked: !!this.settings.preventCheatButtons || this.strictTarget,
            disabled: () => !this.canEdit() || this.strictTarget,
            onChange: (checked) => {
                this.settings.preventCheatButtons = checked;
            }
        });
        this.text({ text: tx("prevent_cheat_buttons_description"), x: 100, y: 400, width: 950, panel: true, padding: 2 });
        if (this.strictTarget) this.text({ text: tx("strict_mode_active"), x: 1150, y: 200, width: 700, panel: true, padding: 2 });
    }

    /* ----------------------------------- log ----------------------------------- */

    private loadLogTab(): void {
        const list = this.container({ x: 100, y: 200, width: 1750, height: 650, scroll: "y" });
        list.classList.add("up-event-log");
        const render = (events: readonly PadlockEvent[] | null) => {
            list.replaceChildren();
            if (events === null || events.length === 0) {
                const empty = document.createElement("div");
                empty.textContent = events === null ? tx("log_unavailable") : tx("log_empty");
                list.append(empty);
                return;
            }
            for (const event of [...events].reverse()) list.append(this.renderEvent(event));
        };
        if (this.target.IsPlayer()) {
            render(playerEventLog());
            return;
        }
        const loading = document.createElement("div");
        loading.textContent = tx("log_loading");
        list.append(loading);
        void fetchEventLog(this.target).then((events) => {
            if (list.isConnected) render(events);
        });
    }

    /** One log line, built with text nodes only (the log comes from another player). */
    private renderEvent(event: PadlockEvent): HTMLElement {
        const row = document.createElement("div");
        row.className = "up-event-log__row";
        const time = document.createElement("span");
        time.className = "up-event-log__time";
        time.textContent = new Date(event.t).toLocaleString();
        const text = document.createElement("span");
        const parts = [t(`settings.padlock_editor.log_kinds.${event.kind}`)];
        if (event.group) {
            const group = AssetGroupGet(this.target.AssetFamily, event.group as AssetGroupName);
            parts.push(group?.Description ?? event.group);
        }
        if (event.by !== undefined) {
            const who = findCharacter(event.by);
            parts.push(who ? `${nickname(who)} (${event.by})` : `#${event.by}`);
        }
        if (event.detail) parts.push(event.detail);
        text.textContent = parts.join(" · ");
        row.append(time, text);
        if (event.kind === "bypass_blocked" || event.kind === "clock_changed" || event.kind === "combination_lockout") {
            row.classList.add("up-event-log__row--warning");
        }
        return row;
    }

    /* --------------------------------- syncing -------------------------------- */

    /** Config of the selected sync source, without secrets (used for display and comparison). */
    private selectedSyncConfig(): PadlockConfig {
        if (this.selectedSyncProfile) {
            const { name: _name, combination, ...config } = this.selectedSyncProfile;
            return combination?.value ? { ...config, combination: { type: combination.type } } : config;
        }
        const { owner: _owner, ...config } = this.settings;
        return publicConfig(config);
    }

    private canSyncZone(group: Group): boolean {
        const config = this.selectedSyncConfig();
        return hasKeyToPadlock(group, Player, this.target) &&
            (config.baseLock === undefined || canUseBaseLockOn(Player, this.target, this.settings.owner, config.baseLock)) &&
            (config.minimumRole === undefined || canSetKeyHolderRoleOn(Player, this.target, config.minimumRole));
    }

    private *padlockZones(): Generator<AssetGroup & { Zone: [number, number, number, number][] }> {
        for (const group of AssetGroup) {
            if (!Array.isArray(group.Zone) || !group.IsItem()) continue;
            const item = InventoryGet(this.target, group.Name);
            if (item && isUltimatePadlock(item, this.target)) yield group as AssetGroup & { Zone: [number, number, number, number][] };
        }
    }

    private runSyncingTab(): void {
        const preview = previewCharacter!;
        DrawCharacter(preview, 1550, 125, 0.85, true);
        const config = this.selectedSyncConfig();
        for (const group of this.padlockZones()) {
            const name = group.Name as Group;
            let colors: { border: string; fill: string } = this.canSyncZone(name)
                ? (this.zonesToSync.has(name) ? ZONE.toSync : ZONE.canSync)
                : ZONE.limited;
            if (isGroupSyncedWithConfig(this.target, name, config)) colors = ZONE.synced;
            const thickness = name === this.group ? 3 + Math.sin(Date.now() / 200) * 0.85 : 2.5;
            DrawAssetGroupZone(preview, group.Zone, 0.85, 1550, 125, preview.HeightRatio, colors.border, thickness, colors.fill);
        }
    }

    private onSyncClick(): void {
        const preview = previewCharacter!;
        for (const group of this.padlockZones()) {
            const name = group.Name as Group;
            if (!this.canSyncZone(name)) continue;
            if (DialogClickedInZone(preview, group.Zone[0], 0.8, 1550, 160, preview.HeightRatio)) {
                if (this.zonesToSync.has(name)) this.zonesToSync.delete(name);
                else this.zonesToSync.add(name);
            }
        }
    }

    private async syncSelectedZones(): Promise<void> {
        if (this.zonesToSync.size === 0) return;
        const config = this.selectedSyncConfig();
        const update: PadlockUpdate = {
            baseLock: config.baseLock,
            minimumRole: config.minimumRole,
            memberNumbers: config.memberNumbers,
            note: config.note,
            preventCheatCommands: config.preventCheatCommands,
            preventCheatButtons: config.preventCheatButtons,
            unlockTime: config.unlockTime,
            combinationToUnlock: this.unlock.value || undefined
        };
        if (this.selectedSyncProfile?.combination?.value) {
            update.combinationToLock = { ...this.selectedSyncProfile.combination };
        } else if (!this.selectedSyncProfile && this.lock.changed) {
            update.combinationToLock = { type: this.lock.type, value: this.lock.value };
        }
        // "Current config" keeps this padlock's existing combination.
        const inheritFrom = !this.selectedSyncProfile ? this.group! : undefined;
        const groups = [...this.zonesToSync];
        if (this.target.IsPlayer()) await syncPlayerPadlocks(Player, groups, update, inheritFrom);
        else sendPadlockSync(this.target, groups, update, inheritFrom);
        this.exit();
        toasts.success({ message: t("toasts.profile_applied"), duration: 3000 });
    }

    private loadSyncingTab(): void {
        this.listen(window, "click", () => this.onSyncClick());
        if (this.saveButton) {
            this.saveButton.style.display = "none";
            this.onDispose(() => {
                if (this.saveButton) this.saveButton.style.display = "";
            });
        }

        const legend: [keyof typeof ZONE, string, number, number][] = [
            ["canSync", "zones_you_can_sync", 220, 60],
            ["limited", "zones_you_cant_sync", 300, 90],
            ["toSync", "zones_to_sync", 400, 60],
            ["synced", "zones_already_synced", 480, 60]
        ];
        for (const [zone, key, y, height] of legend) {
            this.container({
                x: 1250, y, width: 30, height: 30,
                style: { background: ZONE[zone].border, border: "1px solid black" }
            });
            this.text({ text: tx(key), x: 1300, y, fontSize: 2.5, width: 280, height });
        }

        this.text({ text: tx("profile_heading"), x: 200, y: 220, width: 600, panel: true, padding: 2, style: { fontWeight: "bold" } });
        const currentName = tx("current_config");
        this.select({
            x: 200, y: 325, width: 600, padding: 1,
            options: [
                { value: currentName, label: tx("current_config_description") },
                ...(modStorage.padlock.profiles ?? []).map((profile) => ({ value: profile.name, label: profile.name }))
            ],
            value: this.selectedSyncName,
            onChange: (name) => {
                this.selectedSyncName = name;
                this.selectedSyncProfile = name === currentName ? null : modStorage.padlock.profiles?.find((p) => p.name === name) ?? null;
            }
        });
        this.button({
            text: tx("sync_padlocks"), x: 200, y: 815, padding: 2,
            onClick: () => void this.syncSelectedZones()
        });
        this.text({ text: tx("sync_description"), x: 200, y: 450, width: 800, bordered: true, padding: 2 });
    }

    /* -------------------------------- lifecycle -------------------------------- */

    protected override onLoad(): void {
        if (this.isInspect) {
            previewCharacter ??= CharacterCreate(Player.AssetFamily, CharacterType.NPC, "UltimatePadlock_PreviewCharacter");
            ServerAppearanceLoadFromBundle(previewCharacter, previewCharacter.AssetFamily, ServerAppearanceBundle(this.target.Appearance));
            CharacterRefresh(previewCharacter, false);
        }

        this.saveButton = this.button({
            anchor: "bottom-right", x: 80, y: 50, width: 400, padding: 4,
            variant: "filled",
            text: t("common.save"),
            disabled: () => !this.canEdit(),
            onClick: () => void this.save()
        });

        const tabs: Tab[] = [
            { label: tx("tabs.general"), load: () => this.loadGeneralTab() },
            { label: tx("tabs.locking"), load: () => this.loadLockingTab(), run: () => this.runLockingTab() },
            {
                label: tx("tabs.key_holders"),
                load: () => this.loadKeyHoldersTab(),
                run: () => this.runKeyHoldersTab(),
                unload: () => {
                    this.memberNumbersEditor?.commitPending();
                    this.memberNumbersEditor = null;
                }
            },
            { label: tx("tabs.note"), load: () => this.loadNoteTab() },
            { label: tx("tabs.advanced"), load: () => this.loadAdvancedTab() }
        ];
        if (this.isInspect) tabs.push({ label: tx("tabs.log"), load: () => this.loadLogTab() });
        if (this.isInspect) {
            tabs.push({ label: tx("tabs.syncing"), load: () => this.loadSyncingTab(), run: () => this.runSyncingTab() });
        }
        this.tabs({ x: 65, y: 60, width: 1725, tabs });
    }

    protected override onUnload(): void {
        this.saveButton = null;
    }

    protected override onExit(): void {
        if (this.isInspect) returnFromInspectScreen();
    }
}
