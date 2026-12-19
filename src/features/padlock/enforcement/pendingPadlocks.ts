import { TIMING } from "@/config";
import { canPutPadlock } from "@/core/roles";
import { modStorage, saveStorage } from "@/storage";
import { runInternal } from "../guards";
import { groupOf, hasBaseLock, isMarked, mark, unmark } from "../marker";
import { mayChangeLockedItem, playerLocks, registerPadlock } from "../registry";
import { relationshipWithPlayer } from "../relations";

type Group = AssetGroupItemName;

const pendingRemotePadlocks = new Map<Group, { ownerId: number; expiresAt: number }>();

export function expectRemotePadlocks(groups: Group[], ownerId: number): void {
    const expiresAt = Date.now() + TIMING.pendingRemotePadlockTtl;
    for (const group of groups) pendingRemotePadlocks.set(group, { ownerId, expiresAt });
    const registerAll = () => groups.filter((group) => !tryRegisterPendingPadlock(group)).length === 0;
    if (registerAll()) return;
    setTimeout(registerAll, 300);
    setTimeout(registerAll, 1000);
}

function tryRegisterPendingPadlock(group: Group): boolean {
    const pending = pendingRemotePadlocks.get(group);
    if (!pending) return false;
    if (Date.now() > pending.expiresAt || playerLocks()[group]) {
        pendingRemotePadlocks.delete(group);
        return false;
    }
    const item = InventoryGet(Player, group);
    const lockMember = item?.Property?.LockMemberNumber;
    if (!item || !hasBaseLock(item) || (lockMember && lockMember !== pending.ownerId) || !mayChangeLockedItem(Player, pending.ownerId, item)) return false;
    mark(item);
    pendingRemotePadlocks.delete(group);
    registerPadlock(group, pending.ownerId);
    saveStorage();
    return true;
}

export function isPendingPadlock(group: Group): boolean {
    return pendingRemotePadlocks.has(group);
}

export function forgetPendingPadlock(group: Group): void {
    pendingRemotePadlocks.delete(group);
}

export function registerPendingPadlocks(): void {
    for (const group of [...pendingRemotePadlocks.keys()]) tryRegisterPendingPadlock(group);
}

export function acceptRemotePadlocks(controller: number): void {
    if (!modStorage.padlock.enabled) return;
    const allowed = canPutPadlock(modStorage.padlock.putMinimumRole, relationshipWithPlayer(controller));
    const locks = playerLocks();
    let changed = false;
    for (const item of Player.Appearance) {
        if (!isMarked(item) || !hasBaseLock(item)) continue;
        const group = groupOf(item);
        if (locks[group]) continue;
        const lockMember = Number(item.Property?.LockMemberNumber);
        if (allowed && (!Number.isInteger(lockMember) || lockMember === controller)) {
            registerPadlock(group, controller);
        } else {
            unmark(item);
            runInternal(() => InventoryUnlock(Player, group));
        }
        changed = true;
    }
    if (changed) saveStorage();
}
