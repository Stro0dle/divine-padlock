import { pauseOfflineTimers, type TimerConfig } from "@/core/timerRules";
import { modStorage, saveStorage, schedulePersist } from "@/storage";
import { trustedNow } from "../clock";
import { playerLockGroups, storedTimerConfig } from "../registry";

const PERSIST_EVERY_MS = 60_000;
let persistedAt = 0;

function onlineTimerConfigs(): TimerConfig[] {
    const configs = new Set<TimerConfig>();
    for (const config of [...playerLockGroups().map(storedTimerConfig), ...Object.values(modStorage.padlock.slotLock?.timers ?? {})]) {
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
        persistedAt = now;
        saveStorage();
    } else if (now - persistedAt >= PERSIST_EVERY_MS) {
        persistedAt = now;
        schedulePersist();
    }
}
