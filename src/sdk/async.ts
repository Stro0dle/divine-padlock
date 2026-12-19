export interface WaitForOptions {
    timeoutMs?: number
    intervalMs?: number
}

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
            const done = check();
            if (!done && Date.now() < deadline) return;
            clearInterval(timer);
            resolve(done);
        }, intervalMs);
    });
}

export function randomId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
