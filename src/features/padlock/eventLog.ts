import { appendEvent, type LoggedEvent, type PadlockEvent } from "@/core/eventLog";
import { modStorage, schedulePersist } from "@/storage";

let now: () => number = () => Date.now();
export function setEventClock(clock: () => number): void {
    now = clock;
}

export function logPadlockEvent(event: Omit<LoggedEvent, "t">): void {
    modStorage.padlock.log = appendEvent(modStorage.padlock.log, { t: now(), ...event });
    schedulePersist();
}

export function playerEventLog(): readonly PadlockEvent[] {
    return modStorage.padlock.log ?? [];
}
