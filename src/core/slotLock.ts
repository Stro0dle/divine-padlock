import { LIMITS } from "@/config";
import { isBlocker, type Blocker } from "./antiDeaf";
import { isGroupName, isRecord } from "./guards";

type Group = AssetGroupItemName;

export interface SlotLock { groups: Group[]; by?: Blocker }

export function sanitizeSlots(raw: unknown): Group[] {
    return Array.isArray(raw) ? [...new Set(raw.filter(isGroupName))].slice(0, LIMITS.groupNamesMax) : [];
}

export function sanitizeSlotLock(raw: unknown): SlotLock | undefined {
    if (!isRecord(raw)) return undefined;
    const groups = sanitizeSlots(raw.groups);
    if (groups.length === 0) return undefined;
    return isBlocker(raw.by) ? { groups, by: { member: raw.by.member, name: raw.by.name } } : { groups };
}

export const onlyReleasesSlots = (lock: SlotLock | undefined, next: readonly Group[]): boolean => next.every((group) => lock?.groups.includes(group));

export function changedSlotLock(lock: SlotLock | undefined, groups: Group[], by?: Blocker): SlotLock | undefined {
    if (groups.length === 0) return undefined;
    const setter = lock && onlyReleasesSlots(lock, groups) ? lock.by : by;
    return setter ? { groups, by: { member: setter.member, name: setter.name.slice(0, 50) } } : { groups };
}
