const DAY_MS = 24 * 60 * 60_000;
export const ERASE_WINDOW_MS = 2 * DAY_MS;

const HARDCORE = 2;
const EXTREME = 3;

export interface EraseContext {
    worn: boolean
    strict: boolean
    difficulty: number
}

export function eraseDelayDays({ worn, strict, difficulty }: EraseContext): number {
    if (!worn) return 0;
    if (strict || difficulty >= EXTREME) return 7;
    return difficulty === HARDCORE ? 3 : 0;
}

export const eraseReadyAt = (now: number, days: number): number => now + days * DAY_MS;

export type EraseStep = "never" | "free" | "ask" | "waiting" | "ready";

export function eraseStep(days: number, eraseAt: number | undefined, now: number | null): EraseStep {
    if (days === 0) return "free";
    if (eraseAt === undefined) return "ask";
    if (now === null || now < eraseAt) return "waiting";
    return now < eraseAt + ERASE_WINDOW_MS ? "ready" : "ask";
}

export const isEraseTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
