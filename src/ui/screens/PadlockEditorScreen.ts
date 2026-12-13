/** "inspect": a worn padlock, from the item menu. "profile": a saved profile. */
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { cloneDeep } from "lodash-es";
import { faCheck, faClockRotateLeft, faKey, faLayerGroup, faLock, faNoteSticky, faShieldHalved, faUsers, faXmark } from "@fortawesome/free-solid-svg-icons";
import { icon } from "@/sdk/ui/icons";
import { LIMITS } from "@/config";
import { isValidCombination, type CombinationType } from "@/core/combination";
import { allowsMemberNumbers, BASE_LOCKS, BaseLock, KEY_HOLDER_ROLES, KeyHolderRole, isRoleCompatibleWithBaseLock, minimumRoleForBaseLock } from "@/core/roles";
import { publicConfig } from "@/core/syncGroups";
import type { PadlockConfig, PadlockProfile } from "@/core/types";
import { isStrictCombination, type PadlockUpdate } from "@/core/updates";
import { PENALTY_CHOICES, parsePenaltyInput, shiftedUnlockTime } from "@/core/timerRules";
import { eventTime } from "@/features/padlock/clock";
import type { StrictState } from "@/core/strict";
import type { PadlockEvent } from "@/core/eventLog";
import { applyPlayerUpdate, checkPlayerCombination, combinationUnlockMessage, syncPlayerPadlocks, unlockPlayerPadlock, validatePlayerUpdate, type CombinationCheck } from "@/features/padlock/actions";
import { announceConfigChange } from "@/features/padlock/announce";
import { isConfigField, type ConfigField } from "@/core/configChanges";
import { playerEventLog } from "@/features/padlock/eventLog";
import { returnFromInspectScreen } from "@/features/padlock/inspect";
import { fetchRemoteEventLog, hasRemoteSync, isPadlockDraft, isRemoteTarget, pendingPadlockSettings, queuePadlockRemoval, queuePadlockSync, queuePadlockUpdate, verifyRemoteCombination } from "@/features/remoteControl/padlockChanges";
import { fetchEventLog } from "@/features/padlock/keyholders";
import { requestCombinationCheck, sendPadlockSync, sendPadlockUpdate, sendRemovePadlock } from "@/features/padlock/network";
import { canSetKeyHolderRoleOn, canUseBaseLockOn, getPadlockSettings, hasKeyToPadlock, hasSoleKey, isGroupSyncedWithConfig, isSelfPlaced, isUltimatePadlock, selfSetupEndsAt } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { assetDisplayName, findCharacter, itemDisplayName, nickname } from "@/sdk/characters";
import { confirmDialog, promptDialog } from "@/sdk/ui/dialogs";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "@/sdk/ui/layout";
import { checkIcon, el, Screen, TINT, type NavItem } from "@/sdk/ui/screen";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage, storageOf } from "@/storage";
import { renderMemberNumbersEditor, type MemberNumbersEditor } from "@/ui/components/memberNumbersEditor";
import { baseLockLabel, formatDateTime, roleLabel } from "@/ui/labels";
import { SyncSelection, zoneClassNames, type SyncZone, type ZoneStatus } from "@/ui/syncSelection";

type Group = AssetGroupItemName;
type ZonedGroup = AssetGroup & { Name: Group; Zone: [number, number, number, number][] };

export type PadlockEditorArgs =
    | { mode: "inspect"; group: AssetItemGroup; target: Character }
    | { mode: "profile"; profile: PadlockProfile };

/** The item snapshot is not edited here. */
type EditableSettings = PadlockConfig & { owner: number };

const tx = (key: string, params?: Record<string, string | number>) => t(`settings.padlock_editor.${key}`, params);
const combinationTypeLabel = (type: CombinationType) => (type === "password" ? tx("password_placeholder") : tx("pin_placeholder"));

/** "Off", "15 min", "1 h", "1 day"... */
function penaltyLabel(minutes: number): string {
    if (minutes <= 0) return tx("penalty_off");
    if (minutes % 1440 === 0) return tx("penalty_days", { count: minutes / 1440 });
    if (minutes % 60 === 0) return tx("penalty_hours", { count: minutes / 60 });
    return tx("penalty_minutes", { count: minutes });
}

interface CanvasRect { x: number; y: number; width: number; height: number }

/** Fallback when the sync page's layout cannot be measured. */
const DEFAULT_STAGE: CanvasRect = { x: 1430, y: 140, width: 510, height: 830 };

/** In canvas units; null without a canvas. */
function canvasRectOf(element: HTMLElement): CanvasRect | null {
    const canvas = typeof MainCanvas !== "undefined" ? MainCanvas?.canvas?.getBoundingClientRect() : undefined;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    const sx = CANVAS_WIDTH / canvas.width;
    const sy = CANVAS_HEIGHT / canvas.height;
    return { x: (box.left - canvas.left) * sx, y: (box.top - canvas.top) * sy, width: box.width * sx, height: box.height * sy };
}

/** Fits a character (500 x 1000 units at zoom 1) inside `stage`. */
function previewIn(stage: CanvasRect): { x: number; y: number; zoom: number } {
    const zoom = Math.min(0.8, (stage.height - 20) / 1000, (stage.width - 10) / 500);
    return { x: stage.x + (stage.width - 500 * zoom) / 2, y: stage.y + 10, zoom };
}
/** Source select value for "this padlock's own settings". */
const CURRENT_SOURCE = "";

/** Off-screen character for the sync zones; reused between openings. */
let previewCharacter: Character | null = null;

function chip(text: string, tone?: "ok" | "info" | "warn" | "danger" | "accent", glyph?: SVGElement): HTMLElement {
    const element = el("span", `up-chip${tone ? ` up-chip--${tone}` : ""}`);
    if (glyph) element.append(glyph);
    element.append(document.createTextNode(text));
    return element;
}

const FIELD_LABELS: Record<ConfigField, string> = {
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

export class PadlockEditorScreen extends Screen {
    private readonly mode: PadlockEditorArgs["mode"];
    private readonly target: Character;
    private readonly group: Group | null;
    private readonly profileName: string | null;
    private readonly settings: EditableSettings;

    private readonly unlock = { value: "", correct: false };
    /** `cleared`: Reset was pressed, so an empty field removes the combination. */
    private readonly lock: { type: CombinationType; value: string; changed: boolean; cleared: boolean };

    private pinInputs: HTMLInputElement[] = [];
    private memberNumbersEditor: MemberNumbersEditor | null = null;

    private readonly selection = new SyncSelection<Group>();
    private syncSource: string = CURRENT_SOURCE;
    /** Measured from the sync page's right column. */
    private preview = previewIn(DEFAULT_STAGE);

    constructor(args: PadlockEditorArgs) {
        super();
        this.mode = args.mode;
        if (args.mode === "inspect") {
            this.target = args.target;
            this.group = args.group.Name;
            this.profileName = null;
            const { item: _item, ...settings } = cloneDeep(pendingPadlockSettings(args.target, args.group.Name) ?? getPadlockSettings(args.target, args.group.Name)!);
            this.settings = settings;
            this.lock = { type: settings.combination?.type ?? "password", value: "", changed: false, cleared: false };
        } else {
            const { name, combination, ...config } = cloneDeep(args.profile);
            this.target = Player;
            this.group = null;
            this.profileName = name;
            this.settings = { ...config, owner: Player.MemberNumber };
            this.lock = { type: combination?.type ?? "password", value: combination?.value ?? "", changed: false, cleared: false };
        }
        this.settings.minimumRole ??= KeyHolderRole.PUBLIC;
        this.settings.memberNumbers ??= [];
        this.settings.preventCheatCommands ??= false;
        this.settings.preventCheatButtons ??= false;
        this.settings.opaque ??= false;
        this.settings.soleKey ??= false;
        this.settings.hideTimer ??= false;
        this.settings.lockOutfit ??= false;
        this.settings.onlineTimer ??= false;
        this.settings.removeOnTimer ??= false;
        this.settings.penaltyMinutes ??= 0;
        this.settings.baseLock ??= BaseLock.EXCLUSIVE;
        this.settings.note ??= "";
    }

    public get title(): string {
        if (!this.isInspect) return this.profileName ?? "";
        return itemDisplayName(InventoryGet(this.target, this.group!));
    }

    protected override get brandImage(): string {
        return PADLOCK_IMAGE;
    }

    protected override get subtitle(): string {
        if (!this.isInspect) return tx("subtitle_profile");
        const zone = AssetGroupGet(this.target.AssetFamily, this.group!)?.Description ?? this.group!;
        return `${nickname(this.target)} (${this.target.MemberNumber}) · ${zone}`;
    }

    private get isInspect(): boolean {
        return this.mode === "inspect" && this.group !== null;
    }

    /** Wearer uses strict mode (passwords only, cheat protections always on). */
    private get strictTarget(): boolean {
        return this.isInspect && storageOf(this.target)?.padlock.strict === true;
    }

    private get opaque(): boolean {
        return this.isInspect && this.target.IsPlayer() && !!this.settings.opaque;
    }

    /** Wearer without a key, end date hidden by a keyholder. */
    private get timerHidden(): boolean {
        return this.isInspect && this.target.IsPlayer() && !!this.settings.hideTimer &&
            !!this.settings.unlockTime && !hasKeyToPadlock(this.group!, Player, Player);
    }

    /** Wearer's self-placed padlock whose setup window is over. */
    private get selfLocked(): boolean {
        return this.isInspect && this.target.IsPlayer() && isSelfPlaced(Player, this.group!) && selfSetupEndsAt(Player, this.group!) === null;
    }

    /** Only whoever placed it can open it. */
    private get soleKey(): boolean {
        return this.isInspect && hasSoleKey(this.target, this.group!);
    }

    /** Only the placer (never the wearer) sets a single key; the wearer's owner can remove it. */
    private get canSetSoleKey(): boolean {
        if (!this.isInspect) return true;
        if (!this.canEdit() || this.target.IsPlayer()) return false;
        return this.settings.owner === Player.MemberNumber || (this.soleKey && this.target.IsOwnedByCharacter(Player));
    }

    private get acceptsCombination(): boolean {
        // The wearer cannot open a padlock they put on themselves, not even with its combination.
        return this.isInspect && !this.draft && !!this.settings.combination?.type && !this.selfLocked && !this.soleKey;
    }

    /** Put on during /rdress, not sent yet: the settings go with the changes. */
    private get draft(): boolean {
        return this.isInspect && isPadlockDraft(this.target, this.group!);
    }

    /** /rdress target: changes wait and go with the outfit, from any room. */
    private get remote(): boolean {
        return this.isInspect && isRemoteTarget(this.target);
    }

    private get inRoom(): boolean {
        return this.target.IsPlayer() || (ChatRoomCharacter?.some((c) => c.MemberNumber === this.target.MemberNumber) ?? false);
    }

    private canEdit(): boolean {
        if (!this.isInspect || this.draft) return true;
        // Room packets do not reach another room; /rdress sends its own way.
        if (!this.remote && !this.inRoom) return false;
        return this.unlock.correct || hasKeyToPadlock(this.group!, Player, this.target);
    }

    private async verifyCombination(value: string, inputs: HTMLInputElement[]): Promise<void> {
        this.unlock.value = value;
        const result: CombinationCheck | "error" = this.target.IsPlayer()
            ? await checkPlayerCombination(Player.MemberNumber, this.group!, value)
            : this.remote
                ? await verifyRemoteCombination(this.target, this.group!, value)
                : await requestCombinationCheck(this.target, this.group!, value);
        this.unlock.correct = result === "ok";
        for (const input of inputs) {
            input.classList.toggle("up-input--valid", this.unlock.correct);
            input.classList.toggle("up-input--invalid", !this.unlock.correct);
        }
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
        if (this.pinInputs.length === 0 || !this.pinInputs.includes(event.target as HTMLInputElement)) return;
        if (event.key !== "Backspace") return;
        const filled = [...this.pinInputs].reverse().find((input) => input.value !== "");
        if (filled) {
            filled.value = "";
            filled.focus();
        }
        event.preventDefault();
    }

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
            opaque: s.opaque,
            soleKey: s.soleKey,
            hideTimer: s.hideTimer,
            lockOutfit: s.lockOutfit,
            onlineTimer: s.onlineTimer,
            removeOnTimer: s.removeOnTimer,
            penaltyMinutes: s.penaltyMinutes ?? 0,
            unlockTime: s.unlockTime ?? "",
            combinationToUnlock: this.unlock.value || undefined,
            combinationToLock: this.lock.changed ? { type: this.lock.type, value: this.lock.value } : undefined
        };
    }

    private async save(): Promise<void> {
        if (!this.canEdit()) return;
        if (this.lock.changed && this.lock.value !== "" && !isValidCombination(this.lock.type, this.lock.value)) {
            const message = this.lock.type === "pin" ? tx("pin_invalid_hint", { length: LIMITS.pinLength }) : tx("password_invalid_hint");
            toasts.error({ message, duration: 5000 });
            return;
        }
        if (this.strictTarget && this.lock.changed && this.lock.value !== "" && !isStrictCombination(this.lock.type, this.lock.value)) {
            toasts.error({ message: tx("strict_password_hint", { min: LIMITS.strictPasswordMinLength }), duration: 5000 });
            return;
        }
        if (!this.isInspect) this.saveProfile();
        else if (this.remote) queuePadlockUpdate(this.target, this.group!, this.settings, this.buildUpdate());
        else if (this.target.IsPlayer()) await this.applyOwnUpdate();
        else sendPadlockUpdate(this.target, this.group!, this.buildUpdate());
        this.exit();
    }

    private async applyOwnUpdate(): Promise<void> {
        const result = await validatePlayerUpdate(Player, this.buildUpdate(), this.group!);
        if (!result.valid) return;
        const changed = await applyPlayerUpdate(this.group!, result.data, Player.MemberNumber);
        if (changed.length > 0) announceConfigChange(Player);
    }

    private saveProfile(): void {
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
        // A wearer who may not see the end date does not get it through a profile either.
        if (this.timerHidden) delete config.unlockTime;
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
            if (this.remote) queuePadlockRemoval(this.target, this.group!, this.unlock.value);
            else sendRemovePadlock(this.target, this.group!, this.unlock.value);
        }
        this.exit();
    }

    private kv(parent: HTMLElement, key: string, value: string | Node): void {
        const slot = this.row({ parent, label: key });
        const valueElement = el("span", "up-form-row__value");
        valueElement.append(value);
        slot.append(valueElement);
    }

    private statusSection(page: HTMLElement): { status: HTMLElement; owner: Character | null } {
        const status = this.section({ parent: page, title: tx("status") });
        const owner = findCharacter(this.settings.owner) ?? null;
        this.kv(status, tx("owner"), owner ? `${nickname(owner)} (${this.settings.owner})` : `#${this.settings.owner}`);
        this.kv(status, tx("base_lock"), baseLockLabel(this.settings.baseLock ?? BaseLock.EXCLUSIVE));
        return { status, owner };
    }

    private loadOverviewPage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.general"));
        const { status, owner } = this.statusSection(page);
        if (this.soleKey) this.kv(status, tx("sole_key_title"), owner ? nickname(owner) : `#${this.settings.owner}`);
        else this.kv(status, tx("minimum_role"), roleLabel(this.settings.minimumRole ?? KeyHolderRole.PUBLIC));
        this.kv(status, tx("unlock_time"), this.timerHidden ? tx("timer_hidden")
            : this.settings.unlockTime ? formatDateTime(this.settings.unlockTime) : tx("no_timer"));
        this.kv(status, tx("combination"), this.settings.combination?.type ? combinationTypeLabel(this.settings.combination.type) : tx("no_combination"));
        const strict = storageOf(this.target)?.padlock;
        if (this.isInspect && strict?.strict) this.kv(status, t("settings.padlock.strict_title"), this.strictLabel(strict));
        if (this.isInspect && this.target.IsPlayer() && isSelfPlaced(Player, this.group!)) {
            const end = selfSetupEndsAt(Player, this.group!);
            this.text({
                parent: status,
                text: end !== null ? tx("self_setup_open", { time: formatDateTime(new Date(end).toISOString()) }) : tx("self_locked"),
                tone: "warning"
            });
        }

        const ways = this.section({ parent: page, title: tx("padlock_can_be_unlocked") });
        const methods: [boolean, string][] = [
            [true, tx("unlock_by_key_note")],
            [!!this.settings.unlockTime, tx("unlock_by_timer_note")],
            [!!this.settings.combination?.type && !this.soleKey, tx("unlock_by_code_note")]
        ];
        for (const [on, text] of methods) {
            const mark = el("span", `up-mark up-mark--${on ? "on" : "off"}`);
            mark.append(icon(on ? faCheck : faXmark));
            this.row({ parent: ways, label: text, className: on ? "" : "up-form-row--off" }).append(mark);
        }

        if (this.acceptsCombination) this.unlockSection(page);

        const actions = this.section({ parent: page });
        this.button({ parent: actions, text: tx("save_as_profile"), className: "up-link-row", onClick: () => void this.exportProfile() });
    }

    private loadOpaquePage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.general"));
        const { status } = this.statusSection(page);
        this.text({ parent: status, text: tx("opaque_option"), tone: "muted" });
        const note = this.settings.note?.trim();
        if (note) this.text({ parent: this.section({ parent: page, title: tx("tabs.note") }), text: note });
        if (this.acceptsCombination) this.unlockSection(page);
    }

    private strictLabel(state: StrictState): string {
        if (state.strictPermanent) return t("settings.padlock.strict_permanent_short");
        if (state.strictLockedBy !== undefined) {
            const locker = findCharacter(state.strictLockedBy);
            return tx("strict_locked_by", { name: locker ? nickname(locker) : state.strictLockedByName ?? `#${state.strictLockedBy}` });
        }
        return t("common.on");
    }

    /** One digit per box; the last one entered tries the PIN. */
    private onPinInput(input: HTMLInputElement): void {
        if (input.value === "") return;
        if (!/^\d$/.test(input.value[0])) return void (input.value = "");
        if (input.value.length > 1) input.value = input.value[0];
        const empty = this.pinInputs.find((pin) => pin.value === "");
        if (empty) empty.focus();
        else void this.verifyCombination(this.pinInputs.map((pin) => pin.value).join(""), this.pinInputs);
    }

    private unlockSection(parent: HTMLElement): void {
        const section = this.section({
            parent,
            title: tx("unlock_with_combination"),
            description: this.settings.combination!.type === "pin" ? tx("unlock_with_pin_description") : tx("unlock_with_combination_description")
        });
        if (this.settings.combination!.type === "password") {
            const input = this.input({
                parent: section,
                type: "password",
                placeholder: tx("password_placeholder"),
                value: this.unlock.value,
                maxLength: LIMITS.passwordMaxLength,
                onChange: (value) => void this.verifyCombination(value, [input as HTMLInputElement])
            });
        } else {
            this.listen(window, "keydown", (event) => this.onPinKeyDown(event));
            const row = this.container({ parent: section, className: "up-pin" });
            this.pinInputs = [];
            for (let i = 0; i < LIMITS.pinLength; i++) {
                const input = this.input({
                    parent: row,
                    className: "up-input--pin",
                    value: this.unlock.value[i] ?? "",
                    maxLength: 1,
                    inputMode: "numeric",
                    onInput: () => this.onPinInput(input)
                }) as HTMLInputElement;
                this.pinInputs.push(input);
            }
            this.onDispose(() => {
                this.pinInputs = [];
            });
        }
        this.button({
            parent: section, text: tx("remove_padlock"), variant: "danger",
            disabled: () => !this.unlock.correct,
            onClick: () => void this.removeWithCombination()
        });
    }

    private loadLockingPage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.locking"));
        const disabled = () => !this.canEdit();

        const combinationSection = this.section({
            parent: page, title: tx("combination"), description: tx("combination_description")
        });
        if (this.strictTarget) this.lock.type = "password";
        let hint: HTMLElement | null = null;
        const hintText = () => {
            if (this.soleKey) return tx("sole_key_no_combination");
            if (this.strictTarget) return tx("strict_password_hint", { min: LIMITS.strictPasswordMinLength });
            return this.lock.type === "pin" ? tx("pin_weak_hint") : "";
        };
        this.segmented<CombinationType>({
            parent: combinationSection,
            label: tx("combination"),
            items: [
                { label: tx("password_placeholder"), value: "password" },
                { label: tx("pin_placeholder"), value: "pin" }
            ],
            value: () => this.lock.type,
            isDisabled: (value) => disabled() || (this.strictTarget && value === "pin"),
            onChange: (value) => {
                this.lock.type = value;
                combination.value = value === "pin" ? combination.value.replace(/\D/g, "").slice(0, LIMITS.pinLength) : combination.value;
                this.lock.value = combination.value;
                this.lock.changed = combination.value !== "" || this.lock.cleared || !this.isInspect;
                applyLimits();
                if (hint) {
                    hint.textContent = hintText();
                    hint.hidden = hintText() === "";
                }
            }
        });
        const row = this.container({ parent: combinationSection, className: "up-row", style: { flexWrap: "nowrap" } });
        const combination = this.input({
            parent: row,
            placeholder: this.settings.combination?.type ? tx("combination_keep_placeholder") : tx("combination_placeholder"),
            value: this.lock.value,
            disabled,
            onInput: () => {
                if (this.lock.type === "pin") combination.value = combination.value.replace(/\D/g, "");
                this.lock.value = combination.value;
                // A worn padlock keeps its combination when the field is left empty; only Reset removes it.
                this.lock.changed = combination.value !== "" || this.lock.cleared || !this.isInspect;
            }
        });
        this.button({
            parent: row, text: t("common.reset"), variant: "ghost",
            disabled,
            onClick: () => {
                this.lock.value = "";
                this.lock.changed = true;
                this.lock.cleared = true;
                combination.value = "";
                toasts.success({ message: t("toasts.combination_reset"), duration: 3500 });
            }
        });
        const applyLimits = () => {
            combination.maxLength = this.lock.type === "password" ? LIMITS.passwordMaxLength : LIMITS.pinLength;
            const minPassword = this.strictTarget ? LIMITS.strictPasswordMinLength : 1;
            combination.setAttribute("minlength", String(this.lock.type === "password" ? minPassword : LIMITS.pinLength));
            combination.inputMode = this.lock.type === "pin" ? "numeric" : "text";
        };
        applyLimits();
        hint = this.text({ parent: combinationSection, text: hintText(), tone: this.strictTarget ? "warning" : "small" });
        hint.hidden = hintText() === "";

        const timerSection = this.section({
            parent: page, title: tx("unlock_time"), description: tx("timer_description")
        });
        if (this.timerHidden) {
            this.text({ parent: timerSection, text: tx("timer_hidden"), tone: "muted" });
        } else {
            this.timerControls(timerSection, disabled);
        }
    }

    private timerControls(timerSection: HTMLElement, disabled: () => boolean): void {
        const toLocal = (iso: string | undefined) => {
            if (!iso) return "";
            const date = new Date(iso);
            return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
        };
        const timerRow = this.container({ parent: timerSection, className: "up-row", style: { flexWrap: "nowrap" } });
        const unlockTime = this.input({
            parent: timerRow,
            type: "datetime-local",
            value: toLocal(this.settings.unlockTime),
            disabled,
            onChange: (value) => {
                this.settings.unlockTime = value ? new Date(value).toISOString() : "";
            }
        });
        this.button({
            parent: timerRow, text: tx("clear"), variant: "ghost",
            disabled,
            onClick: () => {
                this.settings.unlockTime = "";
                unlockTime.value = "";
                toasts.success({ message: t("toasts.timer_reset"), duration: 3500 });
            }
        });

        const HOUR = 3_600_000;
        const steps: [string, number][] = [["timer_minus_day", -24 * HOUR], ["timer_minus_hour", -HOUR], ["timer_plus_hour", HOUR], ["timer_plus_day", 24 * HOUR]];
        const stepRow = this.container({ parent: timerSection, className: "up-row" });
        for (const [label, delta] of steps) {
            this.button({
                parent: stepRow, text: tx(label), variant: "ghost",
                disabled,
                onClick: () => {
                    this.settings.unlockTime = shiftedUnlockTime(this.settings.unlockTime, delta, eventTime());
                    unlockTime.value = toLocal(this.settings.unlockTime);
                }
            });
        }
        this.toggle({
            parent: timerSection,
            label: tx("hide_timer_label"),
            description: tx("hide_timer_description"),
            checked: () => !!this.settings.hideTimer,
            disabled,
            onChange: (checked) => {
                this.settings.hideTimer = checked;
            }
        });
        this.toggle({
            parent: timerSection,
            label: tx("online_timer_label"),
            description: tx("online_timer_description"),
            checked: () => !!this.settings.onlineTimer,
            disabled,
            onChange: (checked) => {
                this.settings.onlineTimer = checked;
            }
        });
        this.toggle({
            parent: timerSection,
            label: tx("remove_on_timer_label"),
            checked: () => !!this.settings.removeOnTimer,
            disabled,
            onChange: (checked) => {
                this.settings.removeOnTimer = checked;
            }
        });
    }

    private loadKeyHoldersPage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.key_holders"));
        const soleSection = this.section({ parent: page, description: tx("sole_key_description") });
        this.toggle({
            parent: soleSection,
            label: tx("sole_key_title"),
            checked: () => !!this.settings.soleKey,
            disabled: () => !this.canSetSoleKey,
            onChange: (checked) => {
                this.settings.soleKey = checked;
            }
        });

        let mountMembers = () => {};
        const baseSection = this.section({ parent: page, description: tx("base_lock_description") });
        this.segmented({
            parent: this.row({ parent: baseSection, label: tx("base_lock") }),
            menu: true,
            label: tx("base_lock"),
            items: BASE_LOCKS.map((lock) => ({ label: baseLockLabel(lock), value: lock })),
            value: () => this.settings.baseLock ?? BaseLock.EXCLUSIVE,
            onChange: (value) => {
                this.settings.baseLock = value;
                this.settings.minimumRole = minimumRoleForBaseLock(value, this.settings.minimumRole);
                if (!allowsMemberNumbers(value)) this.settings.memberNumbers = [];
                mountMembers();
            },
            isDisabled: (value) =>
                this.isInspect && (!this.canEdit() || !canUseBaseLockOn(Player, this.target, this.settings.owner, value))
        });

        const roleSection = this.section({ parent: page, description: tx("minimum_role_description") });
        this.segmented({
            parent: this.row({ parent: roleSection, label: tx("minimum_role") }),
            menu: true,
            label: tx("minimum_role"),
            items: KEY_HOLDER_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: () => this.settings.minimumRole ?? KeyHolderRole.PUBLIC,
            onChange: (value) => {
                this.settings.minimumRole = value;
            },
            isDisabled: (value) => this.isInspect && (
                !this.canEdit() ||
                !canSetKeyHolderRoleOn(Player, this.target, value) ||
                !isRoleCompatibleWithBaseLock(this.settings.baseLock ?? BaseLock.EXCLUSIVE, value)
            )
        });

        const membersSection = this.section({
            parent: page, title: tx("member_numbers"), description: tx("member_numbers_description")
        });
        const container = this.container({ parent: membersSection });
        // The base lock above decides whether member numbers are allowed.
        mountMembers = () => {
            this.memberNumbersEditor = renderMemberNumbersEditor(container, {
                getNumbers: () => this.settings.memberNumbers ?? [],
                setNumbers: (numbers) => {
                    this.settings.memberNumbers = numbers;
                },
                disabled: !this.canEdit() || !allowsMemberNumbers(this.settings.baseLock ?? BaseLock.EXCLUSIVE),
                disabledReason: tx("member_numbers_exclusive_only")
            });
        };
        mountMembers();
        // A single key replaces roles and member numbers.
        const others = [roleSection, membersSection].map((body) => body.parentElement!);
        this.onRefresh(() => {
            const display = this.settings.soleKey ? "none" : "";
            for (const section of others) if (section.style.display !== display) section.style.display = display;
        });
    }

    private loadNotePage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.note"));
        const section = this.section({ parent: page, description: tx("note_description") });
        const counter = el("span", "up-chip");
        const updateCounter = () => {
            counter.textContent = `${(this.settings.note ?? "").length} / ${LIMITS.noteMaxLength}`;
        };
        const note = this.input({
            parent: section,
            multiline: true,
            style: { height: "14em" },
            value: this.settings.note,
            maxLength: LIMITS.noteMaxLength,
            placeholder: tx("note_placeholder"),
            disabled: () => !this.canEdit(),
            onInput: () => {
                this.settings.note = note.value.slice(0, LIMITS.noteMaxLength);
                updateCounter();
            }
        });
        updateCounter();
        const row = this.container({ parent: section, className: "up-row up-row--end" });
        row.append(counter);
    }

    private loadProtectionPage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.advanced"));
        const section = this.section({ parent: page, description: tx("protection_description") });
        if (this.strictTarget) this.text({ parent: section, text: tx("strict_mode_active"), tone: "small" });
        this.toggle({
            parent: section,
            label: tx("prevent_cheat_commands"),
            description: tx("prevent_cheat_commands_description"),
            checked: () => !!this.settings.preventCheatCommands || this.strictTarget,
            disabled: () => !this.canEdit() || this.strictTarget,
            onChange: (checked) => {
                this.settings.preventCheatCommands = checked;
            }
        });
        this.toggle({
            parent: section,
            label: tx("prevent_cheat_buttons"),
            description: tx("prevent_cheat_buttons_description"),
            checked: () => !!this.settings.preventCheatButtons || this.strictTarget,
            disabled: () => !this.canEdit() || this.strictTarget,
            onChange: (checked) => {
                this.settings.preventCheatButtons = checked;
            }
        });

        const penalty = this.section({ parent: page, title: tx("penalty_title"), description: tx("penalty_description") });
        const CUSTOM = -1;
        const isPreset = () => PENALTY_CHOICES.includes(this.settings.penaltyMinutes ?? 0);
        let custom = !isPreset();
        this.segmented({
            parent: this.row({ parent: penalty, label: tx("penalty_label") }),
            menu: true,
            label: tx("penalty_label"),
            items: [
                ...PENALTY_CHOICES.map((minutes) => ({ label: penaltyLabel(minutes), value: minutes })),
                { label: tx("penalty_custom"), value: CUSTOM }
            ],
            value: () => (custom ? CUSTOM : this.settings.penaltyMinutes ?? 0),
            onChange: (value) => {
                custom = value === CUSTOM;
                if (!custom) this.settings.penaltyMinutes = value;
                customRow.style.display = custom ? "" : "none";
                if (custom) customInput.focus();
            },
            isDisabled: () => !this.canEdit()
        });
        const customSlot = this.row({ parent: penalty, label: tx("penalty_custom_label") });
        // row() returns the control slot: hide the whole row, label included.
        const customRow = customSlot.parentElement!;
        customRow.style.display = custom ? "" : "none";
        const customInput = this.input({
            parent: customSlot,
            placeholder: tx("penalty_custom_placeholder"),
            value: custom ? penaltyLabel(this.settings.penaltyMinutes ?? 0) : "",
            maxLength: 16,
            disabled: () => !this.canEdit(),
            onChange: (value) => {
                const minutes = parsePenaltyInput(value);
                if (minutes === null) {
                    toasts.error({ message: tx("penalty_custom_invalid"), duration: 5000 });
                    return;
                }
                this.settings.penaltyMinutes = minutes;
                customInput.value = penaltyLabel(minutes);
            }
        });

        const wearer = this.section({ parent: page, title: tx("opaque_title") });
        this.toggle({
            parent: wearer,
            label: tx("opaque_label"),
            description: tx("opaque_description"),
            checked: () => !!this.settings.opaque,
            disabled: () => !this.canEdit(),
            onChange: (checked) => {
                this.settings.opaque = checked;
            }
        });
        this.toggle({
            parent: wearer,
            label: tx("lock_outfit_label"),
            description: tx("lock_outfit_description"),
            checked: () => !!this.settings.lockOutfit,
            disabled: () => !this.canEdit(),
            onChange: (checked) => {
                this.settings.lockOutfit = checked;
            }
        });
    }

    private loadLogPage(page: HTMLElement): void {
        this.pageHead(page, tx("tabs.log"), tx("log_description"));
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
            // Newest first.
            const newest = [...events].reverse();
            const pages = Math.ceil(newest.length / PER_PAGE);
            current = Math.min(current, pages - 1);
            for (const event of newest.slice(current * PER_PAGE, (current + 1) * PER_PAGE)) list.append(this.renderEvent(event));
            if (pages <= 1) return;
            const step = (label: string, target: number) => {
                const button = el("button", "up-button up-button--ghost", label);
                button.type = "button";
                button.disabled = target < 0 || target >= pages;
                button.addEventListener("click", () => {
                    if (button.disabled) return;
                    current = target;
                    render(events);
                });
                return button;
            };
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

    /** Text nodes only: the log comes from another player. */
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
            // `detail` is the technical asset name: show the display name.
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
        return modStorage.padlock.profiles?.find((p) => p.name === this.syncSource) ?? null;
    }

    /** Without secrets. */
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
            opaque: !!config.opaque,
            soleKey: !!config.soleKey,
            hideTimer: !!config.hideTimer,
            lockOutfit: !!config.lockOutfit,
            onlineTimer: !!config.onlineTimer,
            removeOnTimer: !!config.removeOnTimer,
            penaltyMinutes: config.penaltyMinutes ?? 0,
            unlockTime: config.unlockTime,
            combinationToUnlock: this.unlock.value || undefined
        };
        const profile = this.syncProfile;
        if (profile?.combination?.value) {
            update.combinationToLock = { ...profile.combination };
        } else if (!profile && this.lock.changed) {
            update.combinationToLock = { type: this.lock.type, value: this.lock.value };
        }
        // "This padlock's settings" keeps this padlock's existing combination.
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

    private loadSyncPage(page: HTMLElement): void {
        const preview = previewCharacter!;
        page.classList.add("up-main--fill");
        this.onDispose(() => page.classList.remove("up-main--fill"));
        this.pageHead(page, tx("tabs.syncing"), tx("sync_source_description"));
        const layout = this.container({ parent: page, className: "up-sync" });
        const left = this.container({ parent: layout, className: "up-sync__side" });
        const stageColumn = this.container({ parent: layout }); // the character is drawn on the canvas behind this column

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
        const legend = this.container({ parent: zonesSection, className: "up-legend" });
        const legendItems: [string, string[]][] = [
            [tx("legend_available"), zoneClassNames("available", false, false)],
            [tx("legend_selected"), zoneClassNames("available", true, false)],
            [tx("legend_synced"), zoneClassNames("synced", false, false)],
            [tx("legend_limited"), zoneClassNames("limited", false, false)]
        ];
        for (const [label, classes] of legendItems) {
            const item = el("span", "up-legend__item");
            const swatch = el("span", [...classes, "up-legend__swatch"].join(" "));
            item.append(swatch, document.createTextNode(label));
            legend.append(item);
        }
        const syncButton = this.button({
            parent: left, variant: "primary", className: "up-button--wide",
            text: this.syncButtonLabel(),
            disabled: () => this.selection.size === 0,
            onClick: () => void this.syncSelectedZones()
        });

        const stage = canvasRectOf(stageColumn) ?? DEFAULT_STAGE;
        this.preview = previewIn(stage);
        this.container({ ...stage, className: "up-stage" });
        const at = this.preview;

        const groups = this.padlockGroups();
        let zones: SyncZone<Group>[] = [];
        const rows = new Map<Group, HTMLButtonElement>();
        const overlays = new Map<Group, HTMLElement[]>();
        const statusChip = new Map<Group, HTMLElement>();

        const toggle = (group: Group) => {
            const zone = zones.find((z) => z.group === group);
            if (!zone) return;
            this.selection.toggle(zone);
            render();
        };
        const hover = (group: Group, on: boolean) => {
            rows.get(group)?.classList.toggle("up-zone-row--hover", on);
            for (const overlay of overlays.get(group) ?? []) overlay.classList.toggle("up-zone--hover", on);
        };

        for (const group of groups) {
            const row = el("button", "up-zone-row");
            row.type = "button";
            const tick = el("span", "up-zone-row__tick");
            tick.append(checkIcon());
            const status = el("span", "up-chip");
            row.append(tick, el("span", "up-zone-row__name", group.Description), status);
            if (group.Name === this.group) row.append(chip(tx("zone_current"), "accent"));
            row.addEventListener("click", () => toggle(group.Name));
            row.addEventListener("mouseenter", () => hover(group.Name, true));
            row.addEventListener("mouseleave", () => hover(group.Name, false));
            list.append(row);
            rows.set(group.Name, row);
            statusChip.set(group.Name, status);

            const rects = group.Zone.map((zone) =>
                DialogGetCharacterZone(preview, zone, at.x, at.y, at.zoom, preview.HeightRatio));
            overlays.set(group.Name, rects.map(([x, y, width, height]) => {
                const overlay = this.button({ x, y, width, height, fontSize: 2.2, tooltip: { text: group.Description, side: "left" } });
                overlay.className = "up-el up-zone";
                overlay.addEventListener("click", () => toggle(group.Name));
                overlay.addEventListener("mouseenter", () => hover(group.Name, true));
                overlay.addEventListener("mouseleave", () => hover(group.Name, false));
                return overlay;
            }));
        }
        if (groups.length === 0) list.append(el("div", "up-empty", tx("sync_nothing")));

        const statusLabel: Record<ZoneStatus, [string, "info" | "danger" | undefined]> = {
            available: [tx("zone_available"), undefined],
            synced: [tx("zone_synced"), "info"],
            limited: [tx("zone_limited"), "danger"]
        };
        const render = () => {
            for (const zone of zones) {
                const selected = this.selection.has(zone.group);
                const current = zone.group === this.group;
                const row = rows.get(zone.group)!;
                row.classList.toggle("up-zone-row--selected", selected);
                row.disabled = zone.status === "limited" && !selected;
                row.setAttribute("aria-pressed", String(selected));
                const [label, tone] = statusLabel[zone.status];
                const status = statusChip.get(zone.group)!;
                // Copying this padlock's own settings onto itself changes nothing worth a status.
                status.textContent = current && this.syncSource === CURRENT_SOURCE && zone.status !== "limited" ? "" : label;
                status.className = `up-chip up-chip--${tone}`;
                for (const overlay of overlays.get(zone.group) ?? []) {
                    const hovered = overlay.classList.contains("up-zone--hover");
                    overlay.className = ["up-el", ...zoneClassNames(zone.status, selected, current), ...(hovered ? ["up-zone--hover"] : [])].join(" ");
                }
            }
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

    private profileOptions(): { value: string; label: string; group: string; disabled?: boolean }[] {
        const group = t("settings.profiles.name");
        const profiles = modStorage.padlock.profiles ?? [];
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
            // Nothing else is reachable: no settings, log, sync or "save as profile".
            this.nav({ items: [{ label: tx("tabs.general"), icon: icon(faLock), tint: TINT.bronze, load: (page) => this.loadOpaquePage(page) }] });
            return;
        }
        if (this.isInspect) items.push({ label: tx("tabs.general"), icon: icon(faLock), tint: TINT.bronze, footer: false, load: (page) => this.loadOverviewPage(page) });
        items.push(
            { label: tx("tabs.locking"), icon: icon(faKey), tint: TINT.orange, footer: true, load: (page) => this.loadLockingPage(page) },
            {
                label: tx("tabs.key_holders"), icon: icon(faUsers), tint: TINT.blue, footer: true,
                load: (page) => this.loadKeyHoldersPage(page),
                unload: () => {
                    this.memberNumbersEditor?.commitPending();
                    this.memberNumbersEditor = null;
                }
            },
            { label: tx("tabs.note"), icon: icon(faNoteSticky), tint: TINT.yellow, footer: true, load: (page) => this.loadNotePage(page) },
            { label: tx("tabs.advanced"), icon: icon(faShieldHalved), tint: TINT.red, footer: true, load: (page) => this.loadProtectionPage(page) }
        );
        // During /rdress both go through it; an older wearer's mod only answers through the room.
        const remoteSync = this.isInspect && hasRemoteSync(this.target);
        if (this.isInspect && (this.inRoom || remoteSync)) {
            items.push({ label: tx("tabs.log"), icon: icon(faClockRotateLeft), tint: TINT.gray, footer: false, load: (page) => this.loadLogPage(page) });
        }
        if (this.isInspect && (!this.remote || remoteSync)) {
            items.push({
                label: tx("tabs.syncing"), icon: icon(faLayerGroup), tint: TINT.purple, footer: false,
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
