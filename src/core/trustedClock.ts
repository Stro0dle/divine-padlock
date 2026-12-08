/**
 * Clock that cannot be moved by changing the computer's date.
 *
 * It is anchored on a time given by the Bondage Club server and advanced with a monotonic
 * clock (`performance.now()`), which ignores system clock changes. Until it has an anchor it
 * reports `null`, and callers must fail closed (a timer never expires on an unknown time).
 */
export class TrustedClock {
    private anchor: { time: number; monotonic: number } | null = null;
    private firstSkew: number | null = null;

    constructor(private readonly monotonic: () => number) {}

    /** Re-anchors the clock on a time received from the server (ms since epoch). */
    sample(serverTime: unknown): boolean {
        if (typeof serverTime !== "number" || !Number.isFinite(serverTime) || serverTime <= 0) return false;
        this.anchor = { time: serverTime, monotonic: this.monotonic() };
        return true;
    }

    get synced(): boolean {
        return this.anchor !== null;
    }

    /** Trusted current time, or `null` before the first server time. */
    now(): number | null {
        if (!this.anchor) return null;
        return this.anchor.time + (this.monotonic() - this.anchor.monotonic);
    }

    /**
     * How far the computer clock moved since the first check (ms, absolute value), or `null`
     * when unknown. A big value means the system date was changed while playing.
     */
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

    /** Forgets the reference used by {@link clockDrift} (after reporting a change). */
    resetDrift(): void {
        this.firstSkew = null;
    }
}
