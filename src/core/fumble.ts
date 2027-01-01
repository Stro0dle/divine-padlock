const WAIT_MS = 10_000;
const FORGET_MS = 10 * 60_000;
const MAX_FUMBLES = 3;

const fumbled = new Map<string, { count: number; at: number }>();

export function mustWaitAfterFumble(padlock: string, now: number): boolean {
    const last = fumbled.get(padlock);
    return !!last && now - last.at < WAIT_MS;
}

export function fumbles(padlock: string, now: number, roll: number): boolean {
    const last = fumbled.get(padlock);
    const count = last && now - last.at < FORGET_MS ? last.count : 0;
    if (count === 0 || (count < MAX_FUMBLES && roll < 0.5)) {
        fumbled.set(padlock, { count: count + 1, at: now });
        return true;
    }
    fumbled.delete(padlock);
    return false;
}
