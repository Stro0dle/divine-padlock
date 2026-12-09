/** Pauses restoring when another mod keeps fighting over the same item (restore loop). */
import { TIMING } from "../config";

export class TriggerCooldown {
    private count = 0;
    private firstTriggerAt = 0;
    private activeUntil = 0;

    constructor(
        private readonly maxTriggers: number = TIMING.maxTriggerCount,
        private readonly window: number = TIMING.cooldownWindow,
        private readonly duration: number = TIMING.cooldownDuration,
        private readonly now: () => number = Date.now
    ) {}

    get active(): boolean {
        return this.now() < this.activeUntil;
    }

    /** `true` when this restore trips the cooldown. Checked every `maxTriggers + 1` restores. */
    recordTrigger(): boolean {
        const now = this.now();
        if (this.count === 0) this.firstTriggerAt = now;
        this.count++;
        if (this.count <= this.maxTriggers) return false;
        this.count = 0;
        if (now - this.firstTriggerAt < this.window) {
            this.activeUntil = now + this.duration;
            return true;
        }
        return false;
    }

    /** Ms. */
    get remaining(): number {
        return Math.max(0, this.activeUntil - this.now());
    }

    reset(): void {
        this.count = 0;
        this.activeUntil = 0;
    }
}
