import { TrustedClock } from "@/core/trustedClock";
import { hook, HookPriority } from "@/sdk/hooks";
import { fromServer, trackServerEvents } from "@/sdk/serverEvents";
import { setEventClock } from "./eventLog";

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
