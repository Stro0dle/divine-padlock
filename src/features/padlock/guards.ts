/**
 * Runtime context used by the anti-cheat to tell legitimate code paths (our own restores,
 * official safewords, incoming server syncs) from external mods tampering with padlocks.
 */
import { TIMING } from "@/config";
import { TriggerCooldown } from "@/core/cooldown";
import { createScopeFlag } from "@/utils/hooks";
import { logPadlockEvent } from "./eventLog";
import { nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";

/** The mod's own unlock / restore operations. */
export const internalAction = createScopeFlag();
/** Official BC safeword flows. */
export const safewordAction = createScopeFlag();
/** Processing of appearance data coming from the server. */
export const serverSync = createScopeFlag();

export function runInternal<T>(fn: () => T): T {
    return internalAction.run(fn);
}

/** True when the current call does not originate from Divine Lockpadlock, a safeword or a server sync. */
export function isExternalContext(): boolean {
    return !internalAction.active && !safewordAction.active && !serverSync.active;
}

/** Pauses restoring when padlocks fight with another mod in a loop. */
export const restoreCooldown = new TriggerCooldown();

let selfSyncSuppressedUntil = 0;

/** Ignore echoes of our own appearance push for a short while. */
export function suppressSelfSync(durationMs: number = TIMING.selfSyncSuppression): void {
    selfSyncSuppressedUntil = Date.now() + durationMs;
}

export function isSelfSyncSuppressed(): boolean {
    return Date.now() < selfSyncSuppressedUntil;
}

let lastTrustedClick = 0;
let clickTrackerInstalled = false;

/** Records genuine user clicks (`isTrusted`) to distinguish them from scripted mod buttons. */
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

/** Announces a blocked bypass attempt in the room (throttled to avoid BC rate limits). */
export function notifyBypassAttempt(actionLabel: string, target: Character): void {
    const now = Date.now();
    if (now - lastBypassNotice < TIMING.bypassNoticeThrottle) return;
    lastBypassNotice = now;
    if (target.IsPlayer()) logPadlockEvent({ kind: "bypass_blocked", detail: actionLabel });
    if (!ServerPlayerIsInChatRoom()) return;
    const actor = nickname(Player);
    // The label (release button, command...) only goes to the log: the room just sees the attempt.
    sendAction(
        target.IsPlayer()
            ? `${actor} tugs at a Divine Lockpadlock, but it holds firm`
            : `${actor} tugs at ${nickname(target)}'s Divine Lockpadlock, but it holds firm`
    );
}
