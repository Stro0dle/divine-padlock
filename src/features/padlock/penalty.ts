/** Cheats, failed escapes and wrong combinations extend running timers only, once per attempt. */
import type { PadlockConfig } from "@/core/types";
import { penalizedUnlockTime } from "@/core/timerRules";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { eventTime } from "./clock";
import { announce, repeated } from "./announce";
import { logPadlockEvent } from "./eventLog";
import { canRemovePadlock, playerLockGroups, playerLocks, storedTimerConfig } from "./registry";
import { hook, HookPriority } from "@/utils/hooks";

/** One click on a cheat button runs several guarded functions: they count as one attempt. */
const ATTEMPT_WINDOW = 10_000;
let lastPenalty = -Infinity;

/** Once per stored config. Returns the largest minutes added. */
function applyPenalty(groups: readonly AssetGroupItemName[], detail: string): number {
    const time = eventTime();
    const done = new Set<PadlockConfig>();
    let added = 0;
    for (const group of groups) {
        const config = storedTimerConfig(group);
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

/** Returns the largest minutes added. */
export function penalizeCheatAttempt(detail: string): number {
    const now = performance.now();
    if (now - lastPenalty < ATTEMPT_WINDOW) return 0;
    const added = applyPenalty(playerLockGroups(), detail);
    if (added === 0) return 0;
    lastPenalty = now;
    toasts.warning({ message: t("penalty.applied", { minutes: added }), duration: 8000 });
    return added;
}

/** The combination limiter already bounds how often this runs. */
export function penalizeWrongCombination(groups: readonly AssetGroupItemName[], by: number): number {
    const self = by === Player.MemberNumber;
    const added = applyPenalty(groups, self ? "wrong combination" : `wrong combination by ${by}`);
    if (added === 0) return 0;
    toasts.warning({ message: t("penalty.wrong_combination", { minutes: added }), duration: 8000 });
    const guesser = findCharacter(by);
    const who = guesser ? nickname(guesser) : `#${by}`;
    announce(`wrong:${by}`, (times, minutes) => `${who} enters a wrong combination: +${minutes} min${repeated(times)}`, added);
    return added;
}

/** Struggle or lock picking in progress on one of the wearer's padlocks. */
let escape: { group: AssetGroupItemName; game: string } | null = null;

function penalizeEscapeAttempt(group: AssetGroupItemName): void {
    const added = applyPenalty([group], "escape attempt");
    if (added === 0) return;
    toasts.warning({ message: t("penalty.escape", { minutes: added }), duration: 8000 });
    announce("escape", (times, minutes) => `${nickname(Player)} tries to escape: +${minutes} min${repeated(times)}`, added);
}

export function registerEscapePenalty(): void {
    hook("StruggleMinigameStart", HookPriority.OBSERVE, (args, next) => {
        const [C, game, prevItem] = args;
        const group = prevItem?.Asset?.Group?.Name as AssetGroupItemName | undefined;
        escape = C?.IsPlayer() && group && playerLocks()[group] && !canRemovePadlock(group, Player, Player)
            ? { group, game }
            : null;
        return next(args);
    });
    hook("StruggleMinigameStop", HookPriority.OBSERVE, (args, next) => {
        const attempt = escape;
        escape = null;
        // Starting the minigame is the attempt: cancelling it (Escape, back, leaving) still counts.
        if (attempt && StruggleProgressCurrentMinigame === attempt.game && playerLocks()[attempt.group]) {
            penalizeEscapeAttempt(attempt.group);
        }
        return next(args);
    });
}
