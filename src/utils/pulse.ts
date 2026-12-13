import { logger } from "@/sdk/log";
import { hook, HookPriority } from "@/utils/hooks";

interface Pulse { tick: () => void; every: number; last: number; timer: ReturnType<typeof setInterval> }

const pulses: Pulse[] = [];

export function pulse(run: () => void, every: number): void {
    const entry: Pulse = {
        every,
        last: performance.now(),
        tick: () => {
            entry.last = performance.now();
            run();
        },
        timer: undefined as never
    };
    entry.timer = setInterval(entry.tick, every);
    pulses.push(entry);
    if (pulses.length > 1) return;
    hook("DrawProcess", HookPriority.OBSERVE, (args, next) => {
        const now = performance.now();
        for (const p of pulses) {
            if (now - p.last < p.every * 3 + 2_000) continue;
            clearInterval(p.timer);
            p.timer = setInterval(p.tick, p.every);
            try {
                p.tick();
            } catch (error) {
                logger.error("Pulse failed:", error);
            }
        }
        return next(args);
    });
}
