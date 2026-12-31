import { CLOCK_MARGIN } from "./eventLog";

export interface KeyUse {
    m: number
    g: string
    t: number
}

export const KEY_USES_MAX = 100;
export const KEY_USE_EXPIRY_MS = 90 * 24 * 60 * 60_000;
const REPEAT_MS = 60_000;

const isGroup = (v: unknown): v is string => typeof v === "string" && /^Item\w{1,40}$/.test(v);

export function sanitizeKeyUses(raw: unknown): KeyUse[] {
    if (!Array.isArray(raw)) return [];
    return raw.slice(-KEY_USES_MAX).filter((use): use is KeyUse =>
        typeof use === "object" && use !== null &&
        Number.isSafeInteger(use.m) && use.m >= 0 && isGroup(use.g) && typeof use.t === "number" && Number.isFinite(use.t))
        .map(({ m, g, t }) => ({ m, g, t }));
}

export function addKeyUses(list: readonly KeyUse[] | undefined, wearer: number, groups: readonly string[], now: number): KeyUse[] {
    const kept = (list ?? []).filter((use) => now - use.t < KEY_USE_EXPIRY_MS);
    for (const g of groups) {
        if (kept.some((use) => use.m === wearer && use.g === g && Math.abs(now - use.t) < REPEAT_MS)) continue;
        kept.push({ m: wearer, g, t: now });
    }
    return kept.slice(-KEY_USES_MAX);
}

export function usedKeyAround(list: readonly KeyUse[] | undefined, wearer: number, group: string, t: number): boolean | undefined {
    const uses = list ?? [];
    if (uses.some((use) => use.m === wearer && use.g === group && Math.abs(use.t - t) <= CLOCK_MARGIN)) return true;
    return uses.length >= KEY_USES_MAX && t < uses[0].t ? undefined : false;
}
