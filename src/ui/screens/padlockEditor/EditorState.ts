import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { cloneDeep } from "lodash-es";
import { LIMITS } from "@/config";
import { isValidCombination, type CombinationType } from "@/core/combination";
import { fumbles, mustWaitAfterFumble } from "@/core/fumble";
import { BaseLock, KeyHolderRole } from "@/core/roles";
import { timerEnd, TIMER_KEYS } from "@/core/timerRules";
import { knowsFeature } from "@/core/featureVersions";
import { PADLOCK_FLAGS, type PadlockProfile } from "@/core/types";
import { isStrictCombination, type PadlockUpdate } from "@/core/updates";
import { applyPlayerUpdate, checkPlayerCombination, combinationUnlockMessage, unlockPlayerPadlock, validatePlayerUpdate, type CombinationCheck } from "@/features/padlock/network/actions";
import { announceConfigChange } from "@/features/padlock/announce";
import { isPadlockDraft, isRemoteTarget, pendingPadlockSettings, queuePadlockRemoval, queuePadlockUpdate, verifyRemoteCombination } from "@/features/remoteControl/padlockChanges";
import { requestCombinationCheck, sendPadlockUpdate, sendRemovePadlock } from "@/features/padlock/network/network";
import { getPadlockSettings, hasKeyToPadlock, hasSoleKey, isSelfPlaced, selfSetupEndsAt } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { el } from "@/sdk/ui/dom";
import { TimerScreen } from "@/ui/screens/TimerScreen";
import { toasts } from "@/sdk/ui/toasts";
import { storageOf } from "@/storage";
import { askProfileName, storeProfile } from "@/ui/components/profiles";
import type { MemberNumbersEditor } from "@/ui/components/memberNumbersEditor";
import { baseLockLabel, memberLabel } from "@/ui/components/labels";
import { tx, type EditableSettings, type Group, type PadlockEditorArgs } from "./shared";

export abstract class EditorState extends TimerScreen {
    private readonly mode: PadlockEditorArgs["mode"];
    protected readonly target: Character;
    protected readonly group: Group | null;
    private readonly profileName: string | null;
    protected readonly settings: EditableSettings;

    protected readonly unlock = { value: "", correct: false, checking: false };
    protected readonly lock: { type: CombinationType; value: string; changed: boolean; cleared: boolean };

    protected memberNumbersEditor: MemberNumbersEditor | null = null;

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
        for (const flag of PADLOCK_FLAGS) this.settings[flag] ??= false;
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

    protected get isInspect(): boolean {
        return this.mode === "inspect" && this.group !== null;
    }

    protected get strictTarget(): boolean {
        return this.isInspect && storageOf(this.target)?.padlock.strict === true;
    }

    protected get opaque(): boolean {
        return this.isInspect && this.target.IsPlayer() && !!this.settings.opaque;
    }

    protected get timerHidden(): boolean {
        return this.isInspect && this.target.IsPlayer() && !!this.settings.hideTimer &&
            timerEnd(this.settings) !== null && !hasKeyToPadlock(this.group!, Player, Player);
    }

    protected get knowsTwoTimers(): boolean {
        return this.target.IsPlayer() || knowsFeature(storageOf(this.target)?.version ?? "", "twoTimers");
    }

    private get selfLocked(): boolean {
        return this.isInspect && this.target.IsPlayer() && isSelfPlaced(Player, this.group!) && selfSetupEndsAt(Player, this.group!) === null;
    }

    protected get soleKey(): boolean {
        return this.isInspect && hasSoleKey(this.target, this.group!);
    }

    protected get canSetSoleKey(): boolean {
        if (!this.isInspect) return true;
        if (!this.canEdit() || this.target.IsPlayer()) return false;
        return this.settings.owner === Player.MemberNumber || (this.soleKey && this.target.IsOwnedByCharacter(Player));
    }

    protected get acceptsCombination(): boolean {
        return this.isInspect && !this.draft && !!this.settings.combination?.type && !this.selfLocked && !this.soleKey;
    }

    private get draft(): boolean {
        return this.isInspect && isPadlockDraft(this.target, this.group!);
    }

    protected get remote(): boolean {
        return this.isInspect && isRemoteTarget(this.target);
    }

    protected get inRoom(): boolean {
        return this.target.IsPlayer() || (ChatRoomCharacter?.some((c) => c.MemberNumber === this.target.MemberNumber) ?? false);
    }

    protected canEdit(): boolean {
        if (!this.isInspect || this.draft) return true;
        if (!this.remote && !this.inRoom) return false;
        return this.unlock.correct || hasKeyToPadlock(this.group!, Player, this.target);
    }

    private get padlockKey(): string {
        return `${this.target.MemberNumber}:${this.group}`;
    }

    protected get cannotTry(): boolean {
        return this.unlock.correct || this.unlock.checking || mustWaitAfterFumble(this.padlockKey, performance.now());
    }

    private checkCombination(value: string): Promise<CombinationCheck | "error"> {
        if (this.target.IsPlayer()) return checkPlayerCombination(Player.MemberNumber, this.group!, value);
        if (this.remote) return verifyRemoteCombination(this.target, this.group!, value);
        return requestCombinationCheck(this.target, this.group!, value);
    }

    protected async verifyCombination(input: HTMLInputElement): Promise<void> {
        const value = input.value;
        if (this.cannotTry || value === "") return;
        this.unlock.checking = true;
        const result = await this.checkCombination(value).finally(() => {
            this.unlock.checking = false;
        });
        if (result === "ok" && !Player.CanInteract() && fumbles(this.padlockKey, performance.now(), Math.random())) {
            input.classList.remove("up-input--invalid");
            toasts.info({ message: tx("tied_hands_fumble"), duration: 7000 });
            return;
        }
        this.unlock.correct = result === "ok";
        if (this.unlock.correct) this.unlock.value = value;
        input.classList.toggle("up-input--valid", this.unlock.correct);
        input.classList.toggle("up-input--invalid", !this.unlock.correct);
        if (this.unlock.correct) {
            toasts.success({ message: t("toasts.correct_combination"), duration: 3000 });
        } else {
            toasts.error({ message: result === "blocked" ? tx("too_many_attempts") : tx("wrong_combination"), duration: 3000 });
        }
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
            onlineTimer: s.onlineTimer,
            bothTimers: s.bothTimers,
            removeOnTimer: s.removeOnTimer,
            penaltyMinutes: s.penaltyMinutes ?? 0,
            unlockTime: s.unlockTime ?? "",
            realTime: s.realTime ?? "",
            combinationToUnlock: this.unlock.value || undefined,
            combinationToLock: this.lock.changed ? { type: this.lock.type, value: this.lock.value } : undefined
        };
    }

    protected async save(): Promise<void> {
        if (!this.canEdit()) return;
        if (this.lock.changed && this.lock.value !== "" && !isValidCombination(this.lock.type, this.lock.value)) {
            const message = this.lock.type === "pin" ? tx("pin_invalid_hint", { min: LIMITS.pinMinLength, max: LIMITS.pinMaxLength }) : tx("password_invalid_hint");
            toasts.error({ message, duration: 5000 });
            return;
        }
        if (this.strictTarget && this.lock.changed && this.lock.value !== "" && !isStrictCombination(this.lock.type, this.lock.value)) {
            toasts.error({ message: tx("strict_password_hint", { min: LIMITS.strictPasswordMinLength }), duration: 5000 });
            return;
        }
        if (!this.isInspect) {
            if (!this.saveProfile()) return;
        } else if (this.remote) queuePadlockUpdate(this.target, this.group!, this.settings, this.buildUpdate());
        else if (this.target.IsPlayer()) await this.applyOwnUpdate();
        else sendPadlockUpdate(this.target, this.group!, this.buildUpdate());
        this.exit();
    }

    private async applyOwnUpdate(): Promise<void> {
        const result = await validatePlayerUpdate(Player, this.buildUpdate(), this.group!);
        if (!result.valid) return;
        const changed = await applyPlayerUpdate(this.group!, result.data);
        if (changed.length > 0) announceConfigChange(Player);
    }

    private saveProfile(): boolean {
        this.memberNumbersEditor?.commitPending();
        const { owner: _owner, combination: _combination, ...config } = this.settings;
        const profile: PadlockProfile = {
            ...config,
            name: this.profileName!,
            combination: this.lock.value ? { type: this.lock.type, value: this.lock.value } : undefined
        };
        if (!storeProfile(profile)) return false;
        toasts.success({ message: t("toasts.profile_saved"), duration: 3000 });
        return true;
    }

    protected async exportProfile(): Promise<void> {
        const name = await askProfileName();
        if (!name) return;
        const { owner: _owner, combination: _combination, ...config } = cloneDeep(this.settings);
        if (this.timerHidden) for (const key of TIMER_KEYS) delete config[key];
        if (storeProfile({ ...config, name })) toasts.success({ message: t("toasts.profile_saved"), duration: 3000 });
    }

    protected async removeWithCombination(): Promise<void> {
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

    protected kv(parent: HTMLElement, key: string, value: string | Node): void {
        const slot = this.row({ parent, label: key });
        const valueElement = el("span", "up-form-row__value");
        valueElement.append(value);
        slot.append(valueElement);
    }

    protected whoLabel(member: number): string {
        const lock = this.group ? InventoryGet(this.target, this.group)?.Property : undefined;
        return memberLabel(member, lock?.LockMemberNumber === member ? lock.LockMemberName : undefined, this.target);
    }

    protected statusSection(page: HTMLElement): HTMLElement {
        const status = this.section({ parent: page, title: tx("status") });
        this.kv(status, tx("owner"), this.whoLabel(this.settings.owner));
        this.kv(status, tx("base_lock"), baseLockLabel(this.settings.baseLock ?? BaseLock.EXCLUSIVE));
        return status;
    }
}
