const MAX_JUMP_MS = 2 * 60_000;

export class TrustedClock {
    private anchor: { time: number; monotonic: number; wall: number; checked: boolean } | null = null;
    private firstSkew: number | null = null;

    constructor(private readonly monotonic: () => number, private readonly wall: () => number = Date.now) {}

    sample(serverTime: unknown, checked = true): boolean {
        if (typeof serverTime !== "number" || !Number.isFinite(serverTime) || serverTime <= 0) return false;
        const monotonic = this.monotonic();
        const wall = this.wall();
        if (checked && this.anchor?.checked) {
            const ahead = serverTime - (this.anchor.time + monotonic - this.anchor.monotonic);
            const wallAhead = serverTime - (this.anchor.time + wall - this.anchor.wall);
            if (ahead > MAX_JUMP_MS && Math.abs(wallAhead) > MAX_JUMP_MS) return false;
        }
        this.anchor = { time: serverTime, monotonic, wall, checked };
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
