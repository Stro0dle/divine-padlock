/**
 * Penalty: each cheat attempt the wearer makes, each failed escape (struggle or lock picking on a
 * padlock they have no key to: a success is undone anyway), and each wrong combination entered on
 * one of their padlocks (by the wearer or anyone else), adds the padlock's penalty to its timer.
 * Applied on the wearer's own client (every combination is checked there), only on padlocks
 * that already have a running timer, and once per attempt.
 */
import type { PadlockConfig } from "@/core/types";
import { penalizedUnlockTime } from "@/core/timerRules";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { eventTime } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { hasKeyToPadlock, playerLockGroups, playerLocks } from "./registry";
import { hook, HookPriority } from "@/utils/hooks";

/** One click on a cheat button runs several guarded functions: they count as one attempt. */
const ATTEMPT_WINDOW = 10_000;
let lastPenalty = -Infinity;

/** The stored config holding the timer of `group` (its synced config, if any). */
function timerConfig(group: AssetGroupItemName): PadlockConfig | undefined {
    return modStorage.padlock.synced?.find((config) => config.groupNames?.includes(group)) ?? playerLocks()[group];
}

/** Adds the penalty of the padlocks on `groups` (once per stored config). Returns the largest added. */
function applyPenalty(groups: readonly AssetGroupItemName[], detail: string): number {
    const time = eventTime();
    const done = new Set<PadlockConfig>();
    let added = 0;
    for (const group of groups) {
        const config = timerConfig(group);
        if (!config || done.has(config)) continue;
        done.add(config);
        const next = penalizedUnlockTime(config.unlockTime, config.penaltyMinutes, time);
        if (!next) continue;
        config.unlockTime = next;
        added = Math.max(added, config.penaltyMinutes ?? 0);
        logPadlockEvent({ kind: "penalty", group, detail: `+${config.penaltyMinutes} min (${detail})` });
    }
    if (added > 0) saveStorage();
    return added;
}

/** Applies the penalty of every worn padlock that has one. Returns the minutes added (largest). */
export function penalizeCheatAttempt(detail: string): number {
    const now = performance.now();
    if (now - lastPenalty < ATTEMPT_WINDOW) return 0;
    const added = applyPenalty(playerLockGroups(), detail);
    if (added === 0) return 0;
    lastPenalty = now;
    toasts.warning({ message: t("penalty.applied", { minutes: added }), duration: 8000 });
    return added;
}

/**
 * A wrong combination was entered by `by` (the wearer or anyone else) on the wearer's padlocks
 * on `groups`: adds their penalty. The combination limiter already bounds how often this runs.
 */
export function penalizeWrongCombination(groups: readonly AssetGroupItemName[], by: number): number {
    const self = by === Player.MemberNumber;
    const added = applyPenalty(groups, self ? "wrong combination" : `wrong combination by ${by}`);
    if (added === 0) return 0;
    toasts.warning({ message: t("penalty.wrong_combination", { minutes: added }), duration: 8000 });
    const guesser = findCharacter(by);
    const who = guesser ? nickname(guesser) : `#${by}`;
    sendAction(`${who} enters a wrong combination: +${added} min`);
    return added;
}

/** Escape the wearer is trying right now (struggle or lock picking on one of their padlocks). */
let escape: { group: AssetGroupItemName; game: string } | null = null;

/** The minigame was really played, not just opened and closed. */
function escapeWasTried(game: string): boolean {
    if (game === "LockPick") return StruggleLockPickTotalTries > 0 || StruggleLockPickProgressCurrentTries > 0;
    return StruggleProgress > 0 || StruggleProgressStruggleCount > 0;
}

/** A failed escape from the padlock on `group` adds its penalty. */
function penalizeEscapeAttempt(group: AssetGroupItemName): void {
    const added = applyPenalty([group], "escape attempt");
    if (added === 0) return;
    toasts.warning({ message: t("penalty.escape", { minutes: added }), duration: 8000 });
    sendAction(`${nickname(Player)} tries to escape: +${added} min`);
}

export function registerEscapePenalty(): void {
    hook("StruggleMinigameStart", HookPriority.OBSERVE, (args, next) => {
        const [C, game, prevItem] = args;
        const group = prevItem?.Asset?.Group?.Name as AssetGroupItemName | undefined;
        escape = C?.IsPlayer() && group && playerLocks()[group] && !hasKeyToPadlock(group, Player, Player)
            ? { group, game }
            : null;
        return next(args);
    });
    hook("StruggleMinigameStop", HookPriority.OBSERVE, (args, next) => {
        const attempt = escape;
        escape = null;
        // Read before BC resets the minigame state.
        if (attempt && StruggleProgressCurrentMinigame === attempt.game && escapeWasTried(attempt.game)) {
            penalizeEscapeAttempt(attempt.group);
        }
        return next(args);
    });
}
