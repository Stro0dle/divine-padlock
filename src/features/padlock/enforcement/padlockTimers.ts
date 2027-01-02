import { timerEnd } from "@/core/timerRules";
import { scheduleSave } from "@/storage";
import { runInternal } from "../guards";
import { scheduleAppearancePush } from "../lockItem";
import { trustedNow } from "../clock";
import { getPadlockSettings, playerLockGroups, removePadlockEntry } from "../registry";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { t } from "@/i18n";

type Group = AssetGroupItemName;

const UNLOCK_ANNOUNCE_DELAY_MS = 2_000;
let unlockedNames: string[] = [];
let removedNames: string[] = [];
let announceTimer: ReturnType<typeof setTimeout> | undefined;

function announceUnlocked(name: string, removed: boolean): void {
    (removed ? removedNames : unlockedNames).push(name);
    if (announceTimer !== undefined) return;
    announceTimer = setTimeout(() => {
        announceTimer = undefined;
        const who = nickname(Player);
        for (const [names, key] of [[unlockedNames, "unlocked"], [removedNames, "fell_off"]] as const) {
            if (names.length === 0) continue;
            sendAction(t(names.length === 1 ? `room.${key}_one` : `room.${key}_many`, { name: who, items: names.join(", ") }));
        }
        unlockedNames = [];
        removedNames = [];
    }, UNLOCK_ANNOUNCE_DELAY_MS);
}

export function expireTimers(onExpire: (group: Group) => void): void {
    const now = trustedNow();
    if (now === null) return;
    const unlocked: Group[] = [];
    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        const end = settings && timerEnd(settings);
        const item = InventoryGet(Player, group);
        if (!item || !settings || typeof end !== "number" || end > now) continue;
        if (settings.onlineTimer && !ServerIsConnected) continue;
        const remove = !!settings.removeOnTimer;
        announceUnlocked(itemDisplayName(item), remove);
        removePadlockEntry(group, { kind: "unlocked_timer" });
        onExpire(group);
        runInternal(() => remove ? InventoryRemove(Player, group, false) : InventoryUnlock(Player, group));
        unlocked.push(group);
    }
    if (unlocked.length > 0) {
        scheduleSave(250);
        scheduleAppearancePush(250, unlocked);
    }
}
