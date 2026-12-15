export class TrustedClock {
    private anchor: { time: number; monotonic: number } | null = null;
    private firstSkew: number | null = null;

    constructor(private readonly monotonic: () => number) {}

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
