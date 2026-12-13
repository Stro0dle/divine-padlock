import { sentOpens, type SentItem } from "@/core/sent";
import { openWearer, touchWearer, type LedgerState, type LedgerWearer } from "@/core/ledger";
import { resolveSafeBaseLock } from "@/core/roles";
import { modStorage, schedulePersist } from "@/storage";
import { eventTime } from "./clock";
import { wearerLockState } from "./relations";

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

export function noteOpened(target: Character | null | undefined, items: readonly SentItem[], only?: string): void {
    const wearer = tracked(target?.MemberNumber);
    if (!target || !wearer) return;
    const state = wearerLockState(target);
    const groups = (Object.keys(wearer.padlocks) as Group[]).filter((group) => {
        const padlock = wearer.padlocks[group]!;
        return sentOpens(items, group, padlock.item, resolveSafeBaseLock(padlock.baseLock, state), only);
    });
    store(openWearer(modStorage.ledger!, target.MemberNumber!, groups, eventTime()));
}
