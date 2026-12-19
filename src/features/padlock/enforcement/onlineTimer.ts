import { pauseOfflineTimers } from "@/core/timerRules";
import type { PadlockConfig } from "@/core/types";
import { modStorage, saveStorage, schedulePersist } from "@/storage";
import { trustedNow } from "../clock";
import { logPadlockEvent } from "../eventLog";
import { playerLockGroups, storedTimerConfig } from "../registry";

const PERSIST_EVERY_MS = 60_000;
let persistedAt = 0;

function onlineTimerConfigs(): PadlockConfig[] {
    const configs = new Set<PadlockConfig>();
    for (const group of playerLockGroups()) {
        const config = storedTimerConfig(group);
        if (config?.onlineTimer && config.unlockTime) configs.add(config);
    }
    return [...configs];
}

export function trackOnlineTime(): void {
    const now = trustedNow();
    if (now === null || !ServerIsConnected) return;
    const configs = onlineTimerConfigs();
    if (configs.length === 0) {
        if (modStorage.padlock.lastSeen !== undefined) {
            delete modStorage.padlock.lastSeen;
            schedulePersist();
        }
        return;
    }
    const gap = pauseOfflineTimers(configs, modStorage.padlock.lastSeen, now);
    modStorage.padlock.lastSeen = now;
    if (gap > 0) {
        logPadlockEvent({ kind: "timer_paused", detail: `+${Math.round(gap / 60_000)} min` });
        persistedAt = now;
        saveStorage();
    } else if (now - persistedAt >= PERSIST_EVERY_MS) {
        persistedAt = now;
        schedulePersist();
    }
}
