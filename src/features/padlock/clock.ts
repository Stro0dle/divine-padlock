/**
 * Server-anchored time used by unlock timers and the combination limiter.
 *
 * BC sets `CurrentTime` from the server at login and advances it with the animation-frame
 * clock, which ignores system date changes; the server then resends its time every minute
 * (`ServerInfo`). Changing the computer's date therefore no longer opens a timed padlock.
 */
import { TrustedClock } from "@/core/trustedClock";
import { hook, HookPriority } from "@/utils/hooks";
import { logPadlockEvent, setEventClock } from "./eventLog";
import { playerLockGroups } from "./registry";

const clock = new TrustedClock(() => performance.now());

/** A system clock change bigger than this is logged. */
const DRIFT_THRESHOLD = 5 * 60_000;

/** Trusted current time, or `null` while unknown (callers must fail closed). */
export function trustedNow(): number | null {
    return clock.now();
}

/** Time stamp for logs: trusted when known, the local clock otherwise. */
export function eventTime(): number {
    return clock.now() ?? Date.now();
}

function checkClockDrift(): void {
    const drift = clock.clockDrift(Date.now());
    if (drift === null || drift < DRIFT_THRESHOLD) return;
    clock.resetDrift();
    clock.clockDrift(Date.now());
    if (playerLockGroups().length > 0) {
        logPadlockEvent({ kind: "clock_changed", detail: `${Math.round(drift / 60_000)} min` });
    }
}

let started = false;

export function startTrustedClock(): void {
    if (started) return;
    started = true;
    // Seed: `CurrentTime` already holds the login server time advanced by the frame clock.
    if (typeof CurrentTime === "number" && CurrentTime > 0) clock.sample(CurrentTime);
    setEventClock(eventTime);

    hook("ServerInfo", HookPriority.OBSERVE, (args, next) => {
        // The drift is measured right after a fresh server sample, so a computer that slept
        // (monotonic clock paused) is never mistaken for a changed system date.
        if (clock.sample(args[0]?.Time)) checkClockDrift();
        return next(args);
    });
}
