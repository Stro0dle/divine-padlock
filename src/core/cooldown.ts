/**
 * Safety valve against restore loops: if padlocks get restored too many times too quickly
 * (usually because another mod keeps fighting over the same item), restoring is paused.
 */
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

    /** Whether restoring is currently paused. */
    get active(): boolean {
        return this.now() < this.activeUntil;
    }

    /**
     * Records one restore. Returns `true` when this restore trips the cooldown.
     * Matches the original behaviour: every `maxTriggers + 1` restores the burst is
     * measured; if it happened inside `window`, the cooldown starts.
     */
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

    /** Milliseconds left before restoring resumes. */
    get remaining(): number {
        return Math.max(0, this.activeUntil - this.now());
    }

    reset(): void {
        this.count = 0;
        this.activeUntil = 0;
    }
}
