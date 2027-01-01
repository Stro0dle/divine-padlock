import { eraseDelayDays, eraseReadyAt, eraseStep, type EraseStep } from "@/core/eraseDelay";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { sendAction, sendTextBeep } from "@/sdk/messaging";
import { eraseStorage, modStorage, saveStorage } from "@/storage";
import { formatDateTime } from "@/ui/components/labels";
import { trustedNow } from "./clock";
import { runInternal } from "./guards";
import { scheduleAppearancePush } from "./lockItem";
import { playerLockGroups, playerLocks } from "./registry";

export function playerEraseDays(): number {
    return eraseDelayDays({ worn: playerLockGroups().length > 0, strict: modStorage.padlock.strict === true, difficulty: Player.GetDifficulty() });
}

export function playerEraseStep(): EraseStep {
    if (modStorage.padlock.strictPermanent) return "never";
    return eraseStep(playerEraseDays(), modStorage.padlock.eraseAt, trustedNow());
}

// Those in the room are told by their own addon, from the synced settings.
function beepAbsentHolders(eraseAt: number): void {
    const holders = new Set([Player.Ownership?.MemberNumber, ...Object.values(playerLocks()).map((entry) => entry.owner)]);
    for (const member of holders) {
        if (typeof member !== "number" || member === Player.MemberNumber || findCharacter(member)) continue;
        sendTextBeep(member, t("ledger.erase_asked", { name: nickname(Player), date: formatDateTime(eraseAt) }));
    }
}

export function askErase(): void {
    const now = trustedNow();
    if (now === null || playerEraseStep() !== "ask") return;
    const eraseAt = eraseReadyAt(now, playerEraseDays());
    modStorage.padlock.eraseAt = eraseAt;
    saveStorage();
    beepAbsentHolders(eraseAt);
}

export function cancelErase(): void {
    delete modStorage.padlock.eraseAt;
    saveStorage();
}

function openPadlocks(): void {
    const groups = playerLockGroups();
    if (groups.length === 0) return;
    for (const group of groups) runInternal(() => InventoryUnlock(Player, group));
    scheduleAppearancePush(250, groups);
    sendAction(t("room.erased", { name: nickname(Player) }));
}

export function eraseData(): boolean {
    const step = playerEraseStep();
    if (step !== "free" && step !== "ready") return false;
    openPadlocks();
    eraseStorage();
    return true;
}
