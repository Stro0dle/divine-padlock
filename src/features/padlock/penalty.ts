/**
 * Cheat penalty: each cheat attempt the wearer makes adds the padlock's penalty to its timer.
 * Only on the wearer's own client (an attempt on someone else is blocked on the cheater's side),
 * only on padlocks that already have a running timer, and once per attempt.
 */
import type { PadlockConfig } from "@/core/types";
import { penalizedUnlockTime } from "@/core/timerRules";
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { eventTime } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { playerLockGroups, playerLocks } from "./registry";

/** One click on a cheat button runs several guarded functions: they count as one attempt. */
const ATTEMPT_WINDOW = 10_000;
let lastPenalty = -Infinity;

/** The stored config holding the timer of `group` (its synced config, if any). */
function timerConfig(group: AssetGroupItemName): PadlockConfig | undefined {
    return modStorage.padlock.synced?.find((config) => config.groupNames?.includes(group)) ?? playerLocks()[group];
}

/** Applies the penalty of every worn padlock that has one. Returns the minutes added (largest). */
export function penalizeCheatAttempt(detail: string): number {
    const now = performance.now();
    if (now - lastPenalty < ATTEMPT_WINDOW) return 0;

    const time = eventTime();
    const done = new Set<PadlockConfig>();
    let added = 0;
    for (const group of playerLockGroups()) {
        const config = timerConfig(group);
        if (!config || done.has(config)) continue;
        done.add(config);
        const next = penalizedUnlockTime(config.unlockTime, config.penaltyMinutes, time);
        if (!next) continue;
        config.unlockTime = next;
        added = Math.max(added, config.penaltyMinutes ?? 0);
        logPadlockEvent({ kind: "penalty", group, detail: `+${config.penaltyMinutes} min (${detail})` });
    }
    if (added === 0) return 0;
    lastPenalty = now;
    saveStorage();
    toasts.warning({ message: t("penalty.applied", { minutes: added }), duration: 8000 });
    return added;
}
