import { cloneDeep } from "lodash-es";
import { LIMITS } from "@/config";
import { BaseLock, minimumRoleForBaseLock } from "@/core/roles";
import { sanitizeEventLog, type PadlockEvent } from "@/core/eventLog";
import type { PadlockConfig, PadlockSettings } from "@/core/types";
import type { PadlockUpdate } from "@/core/updates";
import { applyPlayerUpdate, checkPlayerCombination, syncPlayerPadlocks, unlockPlayerPadlock, validatePlayerUpdate, type CombinationCheck } from "@/features/padlock/network/actions";
import { announceConfigChangeBy } from "@/features/padlock/announce";
import { PadlockUpdateDto } from "@/features/padlock/dto";
import { runInternal } from "@/features/padlock/guards";
import { eventLogFor } from "@/features/padlock/keys/wearerRequests";
import { lockedBy } from "@/features/padlock/marker";
import { getPadlockSettings, playerLocks } from "@/features/padlock/registry";
import { askSoleKeyConsent } from "@/features/padlock/keys/soleKey";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request } from "@/sdk/messaging";
import { validatePayload } from "@/sdk/validation";
import { remoteControlState } from "./state";

type Group = AssetGroupItemName;

interface RemotePadlockChange {
    update?: PadlockUpdate
    remove?: string
}

interface RemotePadlockSync {
    groups: Group[]
    update: PadlockUpdate
    inheritFrom?: Group
}

interface Pending {
    draft?: boolean
    settings?: PadlockSettings
    change: RemotePadlockChange
}

const pending = new Map<Group, Pending>();
let syncs: RemotePadlockSync[] = [];

const VERIFY_REQUEST = "remoteControlVerify";
const LOG_REQUEST = "remoteControlLog";

const isOwnGroup = (record: object, key: string): key is Group => Object.prototype.hasOwnProperty.call(record, key);

export function isRemoteTarget(target: Character): boolean {
    return remoteControlState.interacting && remoteControlState.padlockChanges && target === remoteControlState.target;
}

export function hasRemoteSync(target: Character): boolean {
    return isRemoteTarget(target) && remoteControlState.padlockSync;
}

function leaveSyncs(group: Group): void {
    syncs = syncs
        .map((sync) => ({ ...sync, groups: sync.groups.filter((g) => g !== group) }))
        .filter((sync) => sync.groups.length > 0);
}

export function isPadlockDraft(target: Character, group: Group): boolean {
    return isRemoteTarget(target) && pending.get(group)?.draft === true;
}

export function pendingPadlockSettings(target: Character, group: Group): PadlockSettings | null {
    return isRemoteTarget(target) ? pending.get(group)?.settings ?? null : null;
}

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
    leaveSyncs(group);
    const locks = target.UltimatePadlock?.padlock.locks;
    if (current?.draft && locks) locks[group] = shown;
}

export function queuePadlockSync(target: Character, groups: Group[], update: PadlockUpdate, config: PadlockConfig, inheritFrom?: Group): void {
    const pendingLock = inheritFrom ? pending.get(inheritFrom)?.change.update?.combinationToLock : undefined;
    if (!update.combinationToLock && pendingLock) update = { ...update, combinationToLock: pendingLock };
    const inherited = inheritFrom ? (pendingPadlockSettings(target, inheritFrom) ?? getPadlockSettings(target, inheritFrom))?.combination : undefined;
    const locks = target.UltimatePadlock?.padlock.locks;
    for (const group of groups) {
        leaveSyncs(group);
        const current = pending.get(group);
        const settings = current?.settings ?? getPadlockSettings(target, group);
        if (!settings) continue;
        const shown: PadlockSettings = { ...cloneDeep(config), item: settings.item, owner: settings.owner };
        const lock = update.combinationToLock;
        if (lock?.value) shown.combination = { type: lock.type };
        else if (inherited) shown.combination = cloneDeep(inherited);
        else delete shown.combination;
        pending.set(group, { draft: current?.draft, settings: shown, change: {} });
        if (current?.draft && locks) locks[group] = shown;
    }
    syncs.push({ groups: [...groups], update: cloneDeep(update), inheritFrom });
}

export function queuePadlockRemoval(target: Character, group: Group, combination: string): void {
    pending.set(group, { change: { remove: combination } });
    leaveSyncs(group);
    runInternal(() => InventoryUnlock(target, group));
    CharacterRefresh(target, false);
}

interface RemotePadlockChanges {
    changes?: Partial<Record<Group, RemotePadlockChange>>
    syncs?: RemotePadlockSync[]
}

export function takePadlockChanges(target: Character | null): RemotePadlockChanges | undefined {
    const locks = target?.UltimatePadlock?.padlock.locks;
    const changes: Partial<Record<Group, RemotePadlockChange>> = {};
    const queuedSyncs = syncs;
    syncs = [];
    let any = false;
    for (const [group, { draft, settings, change }] of pending) {
        if (draft && locks && locks[group] === settings) delete locks[group];
        if (change.update || change.remove) {
            changes[group] = change;
            any = true;
        }
    }
    pending.clear();
    if (!any && queuedSyncs.length === 0) return undefined;
    return { changes: any ? changes : undefined, syncs: queuedSyncs.length > 0 ? queuedSyncs : undefined };
}

export async function verifyRemoteCombination(target: Character, group: Group, combination: string): Promise<CombinationCheck | "error"> {
    if (typeof target.MemberNumber !== "number") return "error";
    const response = await request<{ result?: unknown }>(VERIFY_REQUEST, { target: target.MemberNumber, transport: "beep", data: { group, combination } });
    const result = response.ok ? response.data?.result : undefined;
    return result === "ok" || result === "wrong" || result === "blocked" || result === "none" ? result : "error";
}

export async function fetchRemoteEventLog(target: Character): Promise<PadlockEvent[] | null> {
    if (typeof target.MemberNumber !== "number") return null;
    const response = await request<{ log?: unknown }>(LOG_REQUEST, { target: target.MemberNumber, transport: "beep", data: {} });
    return response.ok ? sanitizeEventLog(response.data?.log) : null;
}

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
    onRequest<object>(LOG_REQUEST, null, (_data, sender) => {
        if (!isController(sender.memberNumber)) return undefined;
        const log = eventLogFor(sender.memberNumber);
        return log ? { log } : undefined;
    });
}

function readSync(raw: unknown): { groups: Group[]; update: unknown; inheritFrom?: Group } | null {
    if (typeof raw !== "object" || raw === null) return null;
    const { groups, update, inheritFrom } = raw as Record<string, unknown>;
    if (!Array.isArray(groups)) return null;
    const locks = playerLocks();
    const own = [...new Set(groups.slice(0, LIMITS.groupNamesMax))]
        .filter((group): group is Group => typeof group === "string" && isOwnGroup(locks, group));
    if (own.length === 0) return null;
    if (inheritFrom !== undefined && (typeof inheritFrom !== "string" || !isOwnGroup(locks, inheritFrom))) return null;
    return { groups: own, update, inheritFrom: inheritFrom as Group | undefined };
}

export async function applyRemotePadlockChanges(raw: unknown, rawSyncs: unknown, controller: number, name: string): Promise<boolean> {
    const by = findCharacter(controller);
    let changed = false;
    let configured = false;
    const entries = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? Object.entries(raw) : [];
    for (const [group, change] of entries.slice(0, LIMITS.groupNamesMax)) {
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
        if (result.soleKeyConsent && by) askSoleKeyConsent(by, [group]);
        if (fields.length > 0) changed = configured = true;
    }
    for (const raw of Array.isArray(rawSyncs) ? rawSyncs.slice(0, LIMITS.groupNamesMax) : []) {
        const sync = readSync(raw);
        const dto = sync && await validatePayload(PadlockUpdateDto, sync.update, "remote padlock sync");
        if (!sync || !dto) continue;
        const { consent, changed: synced } = await syncPlayerPadlocks(by ?? controller, sync.groups, dto, sync.inheritFrom);
        if (consent.length > 0 && by) askSoleKeyConsent(by, consent);
        if (synced) changed = configured = true;
    }
    if (configured) announceConfigChangeBy(controller, name);
    return changed;
}
