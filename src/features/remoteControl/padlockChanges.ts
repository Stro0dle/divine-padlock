import { cloneDeep } from "lodash-es";
import { LIMITS } from "@/config";
import { BaseLock, minimumRoleForBaseLock } from "@/core/roles";
import type { PadlockConfig, PadlockSettings } from "@/core/types";
import type { PadlockUpdate } from "@/core/updates";
import {
    applyPlayerUpdate,
    checkPlayerCombination,
    unlockPlayerPadlock,
    validatePlayerUpdate,
    type CombinationCheck
} from "@/features/padlock/actions";
import { announceConfigChangeBy } from "@/features/padlock/announce";
import { PadlockUpdateDto } from "@/features/padlock/dto";
import { runInternal } from "@/features/padlock/guards";
import { lockedBy } from "@/features/padlock/marker";
import { getPadlockSettings, playerLocks } from "@/features/padlock/registry";
import { askSoleKeyConsent } from "@/features/padlock/soleKey";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request } from "@/sdk/messaging";
import { validatePayload } from "@/sdk/validation";
import { remoteControlState } from "./state";

type Group = AssetGroupItemName;

/** Sent to the wearer with the /rdress changes, per padlock. */
export interface RemotePadlockChange {
    update?: PadlockUpdate
    /** Combination that opens it. */
    remove?: string
}

interface Pending {
    /** Put on during this session: the wearer does not know it yet. */
    draft?: boolean
    /** Shown when the padlock is opened again. */
    settings?: PadlockSettings
    change: RemotePadlockChange
}

/**
 * /rdress: padlock changes wait for the outfit and go with it in the same beep,
 * so they reach another room and apply once the new padlocks exist.
 */
const pending = new Map<Group, Pending>();

const VERIFY_REQUEST = "remoteControlVerify";

const isOwnGroup = (record: object, key: string): key is Group => Object.prototype.hasOwnProperty.call(record, key);

export function isRemoteTarget(target: Character): boolean {
    return remoteControlState.interacting && remoteControlState.padlockChanges && target === remoteControlState.target;
}

export function isPadlockDraft(target: Character, group: Group): boolean {
    return isRemoteTarget(target) && pending.get(group)?.draft === true;
}

export function pendingPadlockSettings(target: Character, group: Group): PadlockSettings | null {
    return isRemoteTarget(target) ? pending.get(group)?.settings ?? null : null;
}

/** Default settings for a padlock put on during this session; false if it is not ours. */
export function openPadlockDraft(target: Character, group: Group): boolean {
    const storage = target.UltimatePadlock;
    const item = InventoryGet(target, group);
    if (!isRemoteTarget(target) || !storage || !item || Number(item.Property?.LockMemberNumber) !== Player.MemberNumber) return false;
    const current = pending.get(group);
    let entry = current?.draft ? current.settings : undefined;
    if (!entry || entry.item.name !== item.Asset.Name) {
        entry = { item: { name: item.Asset.Name }, owner: Player.MemberNumber };
        const baseLock = lockedBy(item);
        if (baseLock && baseLock !== BaseLock.EXCLUSIVE) {
            entry.baseLock = baseLock;
            entry.minimumRole = minimumRoleForBaseLock(baseLock);
        }
        if (storage.padlock.strict) {
            entry.preventCheatButtons = true;
            entry.preventCheatCommands = true;
        }
        pending.set(group, { draft: true, settings: entry, change: {} });
    }
    (storage.padlock.locks ??= {})[group] = entry;
    return true;
}

export function queuePadlockUpdate(target: Character, group: Group, edited: PadlockConfig & { owner: number }, update: PadlockUpdate): void {
    const current = pending.get(group);
    const item = (current?.settings ?? getPadlockSettings(target, group))?.item;
    if (!item) return;
    const shown: PadlockSettings = { ...cloneDeep(edited), item };
    const lock = update.combinationToLock;
    if (lock?.value) shown.combination = { type: lock.type };
    else if (lock) delete shown.combination;
    const previous = current?.change.update;
    const merged: PadlockUpdate = {
        ...previous,
        ...update,
        combinationToLock: lock ?? previous?.combinationToLock,
        combinationToUnlock: update.combinationToUnlock || previous?.combinationToUnlock
    };
    pending.set(group, { draft: current?.draft, settings: shown, change: { update: merged } });
    const locks = target.UltimatePadlock?.padlock.locks;
    if (current?.draft && locks) locks[group] = shown;
}

/** The view loses the padlock now; the wearer checks the combination when the changes arrive. */
export function queuePadlockRemoval(target: Character, group: Group, combination: string): void {
    pending.set(group, { change: { remove: combination } });
    // Opened with its combination, not a cheat button.
    runInternal(() => InventoryUnlock(target, group));
    CharacterRefresh(target, false);
}

/** Empties the queue; `undefined` when there is nothing to send. */
export function takePadlockChanges(target: Character | null): Partial<Record<Group, RemotePadlockChange>> | undefined {
    const locks = target?.UltimatePadlock?.padlock.locks;
    const changes: Partial<Record<Group, RemotePadlockChange>> = {};
    let any = false;
    for (const [group, { draft, settings, change }] of pending) {
        // Drafts were only shown here: the wearer's own data replaces them.
        if (draft && locks && locks[group] === settings) delete locks[group];
        if (change.update || change.remove) {
            changes[group] = change;
            any = true;
        }
    }
    pending.clear();
    return any ? changes : undefined;
}

/** Through the /rdress beep: works from another room. */
export async function verifyRemoteCombination(target: Character, group: Group, combination: string): Promise<CombinationCheck | "error"> {
    if (typeof target.MemberNumber !== "number") return "error";
    const response = await request<{ result?: unknown }>(VERIFY_REQUEST, { target: target.MemberNumber, transport: "beep", data: { group, combination } });
    const result = response.ok ? response.data?.result : undefined;
    return result === "ok" || result === "wrong" || result === "blocked" || result === "none" ? result : "error";
}

/** Wearer side: only a member connected through /rdress may check combinations this way. */
export function registerPadlockChangeRequests(isController: (member: number) => boolean): void {
    onRequest<{ group?: unknown; combination?: unknown }>(VERIFY_REQUEST, null, async (data, sender) => {
        const group = data?.group;
        const combination = data?.combination;
        if (!isController(sender.memberNumber) || typeof group !== "string" || !isOwnGroup(playerLocks(), group) ||
            typeof combination !== "string" || combination.length > LIMITS.passwordMaxLength) {
            return { result: "none" };
        }
        return { result: await checkPlayerCombination(sender.memberNumber, group, combination) };
    });
}

/** Wearer side, after the outfit is loaded. Checked like the room packets. */
export async function applyRemotePadlockChanges(raw: unknown, controller: number, name: string): Promise<boolean> {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
    const by = findCharacter(controller);
    let changed = false;
    let configured = false;
    for (const [group, change] of Object.entries(raw).slice(0, LIMITS.groupNamesMax)) {
        if (!isOwnGroup(playerLocks(), group) || typeof change !== "object" || change === null) continue;
        const { update, remove } = change as Record<string, unknown>;
        if (typeof remove === "string" && remove !== "" && remove.length <= LIMITS.passwordMaxLength) {
            if ((await checkPlayerCombination(controller, group, remove)) !== "ok") continue;
            unlockPlayerPadlock(group, { kind: "unlocked_combination", by: controller },
                (items) => t("room.combination_unlock", { name, wearer: nickname(Player), items }));
            changed = true;
            continue;
        }
        if (update === undefined) continue;
        const dto = await validatePayload(PadlockUpdateDto, update, "remote padlock update");
        if (!dto) continue;
        const result = await validatePlayerUpdate(by ?? controller, dto, group);
        if (!result.valid) continue;
        const fields = await applyPlayerUpdate(group, result.data, controller);
        // The consent answer travels through the room.
        if (result.soleKeyConsent && by) askSoleKeyConsent(by, [group]);
        if (fields.length > 0) changed = configured = true;
    }
    if (configured) announceConfigChangeBy(controller, name);
    return changed;
}
