import { BaseLock, minimumRoleForBaseLock } from "@/core/roles";
import type { PadlockEntry } from "@/core/types";
import type { PadlockUpdate } from "@/core/updates";
import { lockedBy } from "@/features/padlock/marker";
import { sendPadlockUpdate } from "@/features/padlock/network";
import { remoteControlState } from "./state";

type Group = AssetGroupItemName;

/**
 * Padlocks put on during /rdress: the wearer only knows them once the changes are applied,
 * so their settings are kept here and sent right after.
 */
const drafts = new Map<Group, { entry: PadlockEntry; update?: PadlockUpdate }>();

export function isPadlockDraft(target: Character, group: Group): boolean {
    return remoteControlState.interacting && target === remoteControlState.target && drafts.has(group);
}

/** Shows the draft as the padlock's settings; false if there is nothing to edit. */
export function openPadlockDraft(target: Character, group: Group): boolean {
    const storage = target.UltimatePadlock;
    const item = InventoryGet(target, group);
    if (!storage || !item || Number(item.Property?.LockMemberNumber) !== Player.MemberNumber) return false;
    let draft = drafts.get(group);
    if (!draft || draft.entry.item.name !== item.Asset.Name) {
        const entry: PadlockEntry = { item: { name: item.Asset.Name }, owner: Player.MemberNumber };
        const baseLock = lockedBy(item);
        if (baseLock && baseLock !== BaseLock.EXCLUSIVE) {
            entry.baseLock = baseLock;
            entry.minimumRole = minimumRoleForBaseLock(baseLock);
        }
        if (storage.padlock.strict) {
            entry.preventCheatButtons = true;
            entry.preventCheatCommands = true;
        }
        draft = { entry };
        drafts.set(group, draft);
    }
    (storage.padlock.locks ??= {})[group] = draft.entry;
    return true;
}

export function savePadlockDraft(target: Character, group: Group, update: PadlockUpdate): void {
    const draft = drafts.get(group);
    if (!draft) return;
    const { combinationToLock, combinationToUnlock: _unlock, unlockTime, ...fields } = update;
    const entry: PadlockEntry = { ...draft.entry, ...fields };
    if (unlockTime) entry.unlockTime = unlockTime;
    else delete entry.unlockTime;
    if (combinationToLock) {
        if (combinationToLock.value) entry.combination = { type: combinationToLock.type };
        else delete entry.combination;
    }
    draft.entry = entry;
    draft.update = { ...draft.update, ...update, combinationToLock: combinationToLock ?? draft.update?.combinationToLock };
    const locks = target.UltimatePadlock?.padlock.locks;
    if (locks) locks[group] = entry;
}

/** Ends the drafts; once the changes are applied, their settings go to the wearer. */
export function closePadlockDrafts(target: Character | null, applied: boolean): void {
    const locks = target?.UltimatePadlock?.padlock.locks;
    for (const [group, draft] of drafts) {
        if (locks?.[group] === draft.entry) delete locks[group];
        if (applied && target && draft.update) sendPadlockUpdate(target, group, draft.update);
    }
    drafts.clear();
}
