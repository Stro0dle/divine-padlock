import { LIMITS } from "@/config";
import { isBlocker, type Blocker } from "./antiDeaf";
import { isGroupName, isRecord } from "./guards";
import { sanitizeTimer, timerEnd, timerOnlyLoosens, type TimerConfig } from "./timerRules";

type Group = AssetGroupItemName;

export type SlotTimers = Partial<Record<Group, TimerConfig>>;
export interface SlotTerms { groups: Group[]; timers?: SlotTimers }
export interface SlotLock extends SlotTerms { by?: Blocker }

export function sanitizeSlots(raw: unknown): Group[] {
    return Array.isArray(raw) ? [...new Set(raw.filter(isGroupName))].slice(0, LIMITS.groupNamesMax) : [];
}

export function sanitizeSlotTerms(raw: { groups?: unknown; timers?: unknown }): SlotTerms {
    const groups = sanitizeSlots(raw.groups);
    const timers: SlotTimers = {};
    for (const group of groups) {
        const timer = isRecord(raw.timers) ? raw.timers[group] : undefined;
        if (isRecord(timer) && timerEnd(sanitizeTimer(timer)) !== null) timers[group] = sanitizeTimer(timer);
    }
    return Object.keys(timers).length > 0 ? { groups, timers } : { groups };
}

export function withoutSlots({ groups, timers }: SlotTerms, ended: readonly Group[]): SlotTerms {
    return sanitizeSlotTerms({ groups: groups.filter((group) => !ended.includes(group)), timers });
}

export function sanitizeSlotLock(raw: unknown): SlotLock | undefined {
    if (!isRecord(raw)) return undefined;
    const terms = sanitizeSlotTerms(raw);
    if (terms.groups.length === 0) return undefined;
    return isBlocker(raw.by) ? { ...terms, by: { member: raw.by.member, name: raw.by.name } } : terms;
}

export function onlyReleasesSlots(lock: SlotLock | undefined, next: SlotTerms): boolean {
    if (next.groups.length === 0) return true;
    return !!lock && next.groups.every((group) => lock.groups.includes(group) && timerOnlyLoosens(lock.timers?.[group] ?? {}, next.timers?.[group] ?? {}));
}

export function changedSlotLock(lock: SlotLock | undefined, terms: SlotTerms, by?: Blocker): SlotLock | undefined {
    if (terms.groups.length === 0) return undefined;
    const setter = lock && onlyReleasesSlots(lock, terms) ? lock.by : by;
    return setter ? { ...terms, by: { member: setter.member, name: setter.name.slice(0, 50) } } : { ...terms };
}
