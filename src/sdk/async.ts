/** Small async helpers. */

export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface WaitForOptions {
    /** Give up after this many milliseconds (default: never). */
    timeoutMs?: number
    /** Polling interval (default 50ms). */
    intervalMs?: number
}

/**
 * Resolves `true` once `condition` holds, or `false` when the timeout elapses first.
 * A throwing condition counts as "not yet".
 */
export function waitFor(condition: () => boolean, options: WaitForOptions = {}): Promise<boolean> {
    const { timeoutMs = Infinity, intervalMs = 50 } = options;
    const deadline = Date.now() + timeoutMs;
    const check = () => {
        try {
            return condition();
        } catch {
            return false;
        }
    };
    return new Promise((resolve) => {
        if (check()) return resolve(true);
        const timer = setInterval(() => {
            if (check()) {
                clearInterval(timer);
                resolve(true);
            } else if (Date.now() >= deadline) {
                clearInterval(timer);
                resolve(false);
            }
        }, intervalMs);
    });
}

/** Random identifier for request correlation (not a secret). */
export function randomId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
