/**
 * Server time advanced by a monotonic clock, so changing the system date does nothing.
 * `null` until anchored: callers must fail closed.
 */
export class TrustedClock {
    private anchor: { time: number; monotonic: number } | null = null;
    private firstSkew: number | null = null;

    constructor(private readonly monotonic: () => number) {}

    /** Ms since epoch. */
    sample(serverTime: unknown): boolean {
        if (typeof serverTime !== "number" || !Number.isFinite(serverTime) || serverTime <= 0) return false;
        this.anchor = { time: serverTime, monotonic: this.monotonic() };
        return true;
    }

    get synced(): boolean {
        return this.anchor !== null;
    }

    now(): number | null {
        if (!this.anchor) return null;
        return this.anchor.time + (this.monotonic() - this.anchor.monotonic);
    }

    /** Absolute ms the system clock moved since the first check; large means the date was changed. */
    clockDrift(localNow: number): number | null {
        const trusted = this.now();
        if (trusted === null) return null;
        const skew = localNow - trusted;
        if (this.firstSkew === null) {
            this.firstSkew = skew;
            return 0;
        }
        return Math.abs(skew - this.firstSkew);
    }

    resetDrift(): void {
        this.firstSkew = null;
    }
}
