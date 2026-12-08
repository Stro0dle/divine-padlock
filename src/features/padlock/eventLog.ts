/**
 * Wearer side of the event log: records padlock events in storage and answers keyholders
 * asking for it.
 */
import { appendEvent, type PadlockEvent } from "@/core/eventLog";
import { modStorage, schedulePersist } from "@/storage";

/** Clock injected by `clock.ts` (avoids an import cycle). */
let now: () => number = () => Date.now();
export function setEventClock(clock: () => number): void {
    now = clock;
}

/** Appends an event to the player's log and saves soon. */
export function logPadlockEvent(event: Omit<PadlockEvent, "t">): void {
    modStorage.padlock.log = appendEvent(modStorage.padlock.log, { t: now(), ...event });
    schedulePersist();
}

export function playerEventLog(): readonly PadlockEvent[] {
    return modStorage.padlock.log ?? [];
}
