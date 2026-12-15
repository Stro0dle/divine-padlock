import { TIMING } from "@/config";
import { TriggerCooldown } from "@/core/cooldown";
import { createScopeFlag } from "@/utils/hooks";
import { logPadlockEvent } from "./eventLog";
import { nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { t } from "@/i18n";

export const internalAction = createScopeFlag();
export const safewordAction = createScopeFlag();
export const serverSync = createScopeFlag();
export const batchLock = createScopeFlag();

export function runInternal<T>(fn: () => T): T {
    return internalAction.run(fn);
}

export function isExternalContext(): boolean {
    return !internalAction.active && !safewordAction.active && !serverSync.active;
}

export const restoreCooldown = new TriggerCooldown();

let selfSyncSuppressedUntil = 0;

export function suppressSelfSync(durationMs: number = TIMING.selfSyncSuppression): void {
    selfSyncSuppressedUntil = Date.now() + durationMs;
}

export function isSelfSyncSuppressed(): boolean {
    return Date.now() < selfSyncSuppressedUntil;
}

let lastTrustedClick = 0;
let clickTrackerInstalled = false;

export function installTrustedClickTracker(): void {
    if (clickTrackerInstalled) return;
    clickTrackerInstalled = true;
    const record = (event: Event) => {
        if (event.isTrusted) lastTrustedClick = Date.now();
    };
    for (const type of ["pointerdown", "mousedown", "click"]) {
        window.addEventListener(type, record, { capture: true, passive: true });
    }
}

export function hadRecentTrustedClick(): boolean {
    return Date.now() - lastTrustedClick < TIMING.trustedClickWindow;
}

let lastBypassNotice = 0;

export function notifyBypassAttempt(actionLabel: string, target: Character): void {
    const now = Date.now();
    if (now - lastBypassNotice < TIMING.bypassNoticeThrottle) return;
    lastBypassNotice = now;
    if (target.IsPlayer()) logPadlockEvent({ kind: "bypass_blocked", detail: actionLabel });
    if (!ServerPlayerIsInChatRoom()) return;
    const actor = nickname(Player);
    sendAction(
        target.IsPlayer()
            ? t("room.bypass_self", { name: actor })
            : t("room.bypass_other", { name: actor, wearer: nickname(target) })
    );
}
