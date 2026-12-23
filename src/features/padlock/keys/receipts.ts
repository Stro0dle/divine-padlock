import { sentOpens, type SentItem } from "@/core/sent";
import { openWearer, touchWearer, type LedgerPadlock, type LedgerState, type LedgerWearer } from "@/core/ledger";
import { resolveSafeBaseLock, type BaseLock } from "@/core/roles";
import type { PadlockEntry } from "@/core/types";
import { addKeyUses } from "@/core/keyUses";
import { modStorage, schedulePersist } from "@/storage";
import { eventTime } from "../clock";
import { wearerLockState } from "../relations";
import { getPadlockSettings } from "../registry";

type Group = AssetGroupItemName;

function tracked(memberNumber: number | undefined): LedgerWearer | undefined {
    if (typeof memberNumber !== "number" || memberNumber === Player.MemberNumber) return undefined;
    return modStorage.ledger?.[String(memberNumber)];
}

function store(next: LedgerState): void {
    if (next === modStorage.ledger) return;
    modStorage.ledger = next;
    schedulePersist();
}

export function noteOwnAction(memberNumber: number | undefined, rebase = false): void {
    if (tracked(memberNumber)) store(touchWearer(modStorage.ledger!, memberNumber!, eventTime(), rebase));
}

function knownPadlocks(target: Character): Map<Group, { item: string; baseLock?: BaseLock }> {
    const known = new Map<Group, { item: string; baseLock?: BaseLock }>();
    for (const [group, padlock] of Object.entries(tracked(target.MemberNumber)?.padlocks ?? {}) as [Group, LedgerPadlock][]) {
        known.set(group, { item: padlock.item, baseLock: padlock.baseLock });
    }
    for (const [group, entry] of Object.entries(target.UltimatePadlock?.padlock.locks ?? {}) as [Group, PadlockEntry][]) {
        known.set(group, { item: entry.item.name, baseLock: getPadlockSettings(target, group)?.baseLock });
    }
    return known;
}

function noteKeyUses(target: Character, items: readonly SentItem[], only?: string): void {
    const memberNumber = target.MemberNumber;
    if (typeof memberNumber !== "number" || memberNumber === Player.MemberNumber) return;
    const state = wearerLockState(target);
    const groups = [...knownPadlocks(target)].filter(([group, { item, baseLock }]) =>
        sentOpens(items, group, item, resolveSafeBaseLock(baseLock, state), only)).map(([group]) => group);
    if (groups.length === 0) return;
    modStorage.keyUses = addKeyUses(modStorage.keyUses, memberNumber, groups, eventTime());
    schedulePersist();
}

export function noteOpened(target: Character | null | undefined, items: readonly SentItem[], only?: string): void {
    if (target) noteKeyUses(target, items, only);
    const wearer = tracked(target?.MemberNumber);
    if (!target || !wearer) return;
    const state = wearerLockState(target);
    const groups = (Object.keys(wearer.padlocks) as Group[]).filter((group) => {
        const padlock = wearer.padlocks[group]!;
        return sentOpens(items, group, padlock.item, resolveSafeBaseLock(padlock.baseLock, state), only);
    });
    store(openWearer(modStorage.ledger!, target.MemberNumber!, groups, eventTime()));
}
