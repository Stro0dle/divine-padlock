import { faCheck, faXmark } from "@fortawesome/free-solid-svg-icons";
import { icon } from "@/sdk/ui/icons";
import { LIMITS } from "@/config";
import type { CombinationType } from "@/core/combination";
import { allowsMemberNumbers, BASE_LOCKS, BaseLock, KEY_HOLDER_ROLES, KeyHolderRole, isRoleCompatibleWithBaseLock, minimumRoleForBaseLock } from "@/core/roles";
import { PENALTY_CHOICES, parsePenaltyInput, timerEnd } from "@/core/timerRules";
import type { StrictState } from "@/core/strict";
import { canSetKeyHolderRoleOn, canUseBaseLockOn, isSelfPlaced, selfSetupEndsAt } from "@/features/padlock/registry";
import { t } from "@/i18n";
import { nickname } from "@/sdk/characters";
import { el } from "@/sdk/ui/dom";
import { toasts } from "@/sdk/ui/toasts";
import { storageOf } from "@/storage";
import { renderMemberNumbersEditor } from "@/ui/components/memberNumbersEditor";
import { baseLockLabel, formatDateTime, memberLabel, roleLabel } from "@/ui/components/labels";
import { combinationTypeLabel, penaltyLabel, tx } from "./shared";
import { EditorTimer } from "./EditorTimer";

export abstract class EditorPages extends EditorTimer {
    protected loadOverviewPage(page: HTMLElement): void {
        this.pageHead(tx("tabs.general"));
        const status = this.statusSection(page);
        if (this.soleKey) this.kv(status, tx("sole_key_title"), this.whoLabel(this.settings.owner));
        else this.kv(status, tx("minimum_role"), roleLabel(this.settings.minimumRole ?? KeyHolderRole.PUBLIC));
        this.timerStatus(status);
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
            [timerEnd(this.settings) !== null, tx("unlock_by_timer_note")],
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

    protected loadOpaquePage(page: HTMLElement): void {
        this.pageHead(tx("tabs.general"));
        const status = this.statusSection(page);
        this.text({ parent: status, text: tx("opaque_option"), tone: "muted" });
        const note = this.settings.note?.trim();
        if (note) this.text({ parent: this.section({ parent: page, title: tx("tabs.note") }), text: note });
        if (this.acceptsCombination) this.unlockSection(page);
    }

    private strictLabel(state: StrictState): string {
        if (state.strictPermanent) return t("settings.padlock.strict_permanent_short");
        if (state.strictLockedBy !== undefined) return tx("strict_locked_by", { name: memberLabel(state.strictLockedBy, state.strictLockedByName, this.target) });
        return t("common.on");
    }

    private unlockSection(parent: HTMLElement): void {
        const section = this.section({
            parent,
            title: tx("unlock_with_combination"),
            description: this.settings.combination!.type === "pin" ? tx("unlock_with_pin_description") : tx("unlock_with_combination_description")
        });
        const pin = this.settings.combination!.type === "pin";
        const row = this.container({ parent: section, className: "up-row", style: { flexWrap: "nowrap" } });
        const input = this.input({
            parent: row,
            masked: true,
            placeholder: tx(pin ? "pin_placeholder" : "password_placeholder"),
            value: this.unlock.value,
            maxLength: pin ? LIMITS.pinMaxLength : LIMITS.passwordMaxLength,
            inputMode: pin ? "numeric" : "text",
            onInput: () => {
                if (pin) input.value = input.value.replace(/\D/g, "");
            }
        }) as HTMLInputElement;
        this.listen(input, "keydown", (event) => {
            if ((event as KeyboardEvent).key === "Enter") void this.verifyCombination(input);
        });
        this.button({
            parent: row, text: t("common.confirm"),
            disabled: () => this.cannotTry,
            onClick: () => void this.verifyCombination(input)
        });
        this.button({
            parent: section, text: tx("remove_padlock"), variant: "danger",
            disabled: () => !this.unlock.correct,
            onClick: () => void this.removeWithCombination()
        });
    }

    protected loadLockingPage(page: HTMLElement): void {
        this.pageHead(tx("tabs.locking"));
        const disabled = () => !this.canEdit();

        const combinationSection = this.section({
            parent: page, title: tx("combination"), description: tx("combination_description")
        });
        this.combinationControls(combinationSection, disabled);

        this.timerSections(page, {
            timer: this.settings, hidden: this.timerHidden, disabled,
            outdated: this.knowsTwoTimers ? undefined : t("owner_settings.outdated", { name: nickname(this.target) }),
            removal: { label: tx("remove_on_timer_label") }
        });
    }

    private combinationControls(combinationSection: HTMLElement, disabled: () => boolean): void {
        if (this.strictTarget) this.lock.type = "password";
        let hint: HTMLElement | null = null;
        const markChanged = () => {
            this.lock.value = combination.value;
            this.lock.changed = combination.value !== "" || this.lock.cleared || !this.isInspect;
        };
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
                combination.value = value === "pin" ? combination.value.replace(/\D/g, "").slice(0, LIMITS.pinMaxLength) : combination.value;
                markChanged();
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
                markChanged();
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
            combination.maxLength = this.lock.type === "password" ? LIMITS.passwordMaxLength : LIMITS.pinMaxLength;
            const minPassword = this.strictTarget ? LIMITS.strictPasswordMinLength : 1;
            combination.setAttribute("minlength", String(this.lock.type === "password" ? minPassword : LIMITS.pinMinLength));
            combination.inputMode = this.lock.type === "pin" ? "numeric" : "text";
        };
        applyLimits();
        hint = this.text({ parent: combinationSection, text: hintText(), tone: this.strictTarget ? "warning" : "small" });
        hint.hidden = hintText() === "";
    }

    protected loadKeyHoldersPage(page: HTMLElement): void {
        this.pageHead(tx("tabs.key_holders"));
        const soleSection = this.section({ parent: page, description: tx("sole_key_description") });
        this.flagToggle(soleSection, "soleKey", tx("sole_key_title"), undefined, () => !this.canSetSoleKey);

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
        mountMembers = () => {
            this.memberNumbersEditor = renderMemberNumbersEditor(container, {
                getNumbers: () => this.settings.memberNumbers ?? [],
                setNumbers: (numbers) => {
                    this.settings.memberNumbers = numbers;
                },
                disabled: !this.canEdit() || !allowsMemberNumbers(this.settings.baseLock ?? BaseLock.EXCLUSIVE),
                disabledReason: tx("member_numbers_exclusive_only"),
                target: this.target
            });
        };
        mountMembers();
        const others = [roleSection, membersSection].map((body) => body.parentElement!);
        this.onRefresh(() => {
            const display = this.settings.soleKey ? "none" : "";
            for (const section of others) if (section.style.display !== display) section.style.display = display;
        });
    }

    protected loadNotePage(page: HTMLElement): void {
        this.pageHead(tx("tabs.note"));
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

    protected loadProtectionPage(page: HTMLElement): void {
        this.pageHead(tx("tabs.advanced"));
        const section = this.section({ parent: page, description: tx("protection_description") });
        if (this.strictTarget) this.text({ parent: section, text: tx("strict_mode_active"), tone: "small" });
        this.flagToggle(section, "preventCheatCommands", tx("prevent_cheat_commands"), tx("prevent_cheat_commands_description"), () => !this.canEdit(), () => this.strictTarget);
        this.flagToggle(section, "preventCheatButtons", tx("prevent_cheat_buttons"), tx("prevent_cheat_buttons_description"), () => !this.canEdit(), () => this.strictTarget);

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
        this.flagToggle(wearer, "opaque", tx("opaque_label"), tx("opaque_description"), () => !this.canEdit());
    }
}
