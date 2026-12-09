/** Server-anchored time, so changing the computer's date cannot open a timed padlock. */
import { TrustedClock } from "@/core/trustedClock";
import { hook, HookPriority } from "@/utils/hooks";
import { logPadlockEvent, setEventClock } from "./eventLog";
import { playerLockGroups } from "./registry";

const clock = new TrustedClock(() => performance.now());

/** System clock jumps above this are logged. */
const DRIFT_THRESHOLD = 5 * 60_000;

/** `null` while unknown: callers must fail closed. */
export function trustedNow(): number | null {
    return clock.now();
}

/** Falls back to the local clock for logs. */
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
        // Measured right after a server sample, so a sleeping computer is not taken for a date change.
        if (clock.sample(args[0]?.Time)) checkClockDrift();
        return next(args);
    });
}
