import { canChangeStrictLockOption, strictMinimumEndsAt } from "@/core/strict";
import { disablePlayerStrict, enablePlayerStrict, makePlayerStrictPermanent, playerCanMakeStrictPermanent, playerStrictBlock } from "@/features/padlock/strict/strict";
import { t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { el } from "@/sdk/ui/dom";
import { Screen } from "@/sdk/ui/screen";
import { toasts } from "@/sdk/ui/toasts";
import { findCharacter } from "@/sdk/characters";
import { modStorage, saveStorage } from "@/storage";
import { formatDateTime, memberLabel, strictLabel } from "@/ui/components/labels";
import { playerCollarLocked, proposeCollarLock } from "@/features/padlock/strict/collarLock";
import { ownerAbsent } from "@/features/padlock/strict/ownerAbsence";
import { playerSettingsLocked } from "@/features/padlock/strict/ownerSettings";
import { tp, tx, absenceNote, strictStatus } from "./shared";

export abstract class StrictPage extends Screen {
    protected value(parent: HTMLElement, label: string, value: string): void {
        this.row({ parent, label }).append(el("span", "up-form-row__value", value));
    }

    protected link(parent: HTMLElement, text: string, action: { onClick?: () => void; href?: string }): void {
        this.button({ parent, text, className: `up-link-row${action.href ? " up-link-row--external" : ""}`, ...action });
    }

    protected loadStrict(page: HTMLElement): void {
        const padlock = modStorage.padlock;
        this.pageHead(page, tp("strict_title"), tp("strict_description"));
        const status = this.section({ parent: page });
        this.value(status, tp("strict_title"), strictLabel(modStorage.padlock));
        if (padlock.strict) {
            if (padlock.strictBy !== undefined) this.value(status, tx("strict_by"), memberLabel(padlock.strictBy, padlock.strictByName));
            if (typeof padlock.strictSince === "number") this.value(status, tx("strict_since"), formatDateTime(padlock.strictSince));
            const minimum = strictMinimumEndsAt(padlock);
            if (minimum !== null && !padlock.strictPermanent) this.value(status, tx("strict_minimum"), formatDateTime(minimum));
            if (!padlock.strictPermanent) {
                this.value(status, tx("strict_locker"), padlock.strictLockedBy !== undefined ? memberLabel(padlock.strictLockedBy, padlock.strictLockedByName) : "—");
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
        const name = memberLabel(lockedTo, padlock.collarLockedToName);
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
                if (done) this.reload();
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
                this.reload();
            }
        });
    }

    private strictOnControls(section: HTMLElement, slot: HTMLElement): void {
        this.button({
            parent: slot,
            text: tp("strict_disable"),
            disabled: () => playerStrictBlock() !== null,
            onClick: () => {
                if (disablePlayerStrict()) this.reload();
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
                if (makePlayerStrictPermanent()) this.reload();
            }
        });
    }
}
