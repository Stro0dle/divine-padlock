import { TrustedClock } from "@/core/trustedClock";
import { hook, HookPriority } from "@/utils/hooks";
import { fromServer, trackServerEvents } from "@/sdk/serverEvents";
import { logPadlockEvent, setEventClock } from "./eventLog";
import { playerLockGroups } from "./registry";

const monotonic = performance.now.bind(performance);
const clock = new TrustedClock(() => monotonic(), Date.now.bind(Date));

const DRIFT_THRESHOLD = 5 * 60_000;

export function trustedNow(): number | null {
    return clock.now();
}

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
    trackServerEvents();
    if (typeof CurrentTime === "number" && CurrentTime > 0) clock.sample(CurrentTime, false);
    setEventClock(eventTime);

    hook("ServerInfo", HookPriority.OBSERVE, (args, next) => {
        if (fromServer(args[0]) && clock.sample(args[0]?.Time)) checkClockDrift();
        return next(args);
    });
}
