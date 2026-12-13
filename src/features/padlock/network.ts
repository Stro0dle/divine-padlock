import { modStorage } from "@/storage";
import { applyPlayerUpdate, checkPlayerCombination, combinationUnlockMessage, syncPlayerPadlocks, unlockPlayerPadlock, validatePlayerUpdate, type CombinationCheck } from "./actions";
import { CombinationMessage, CombinationResultMessage, PutPadlockMessage, SyncPadlocksMessage, UpdatePadlockMessage, VerifyCombinationMessage, type PadlockUpdateDto } from "./dto";
import { expectRemotePadlocks } from "./enforcement";
import { announceConfigChange } from "./announce";
import { askSoleKeyConsent, registerSoleKeyPackets } from "./soleKey";
import { restoreCooldown } from "./guards";
import { canPutPadlockOn, playerLocks } from "./registry";
import { noteOwnAction } from "./receipts";
import { logger } from "@/sdk/log";
import { onPacket, sendPacket } from "@/sdk/messaging";

type Group = AssetGroupItemName;

const PACKET = {
    put: "putPadlock",
    update: "changePadlockSettings",
    sync: "syncPadlockConfigurations",
    remove: "removePadlock",
    verify: "verifyCombination",
    verifyResult: "combinationResult"
} as const;

const isForPlayer = (data: { targetMemberNumber?: number }) => data.targetMemberNumber === Player.MemberNumber;

export function registerPadlockPackets(): void {
    registerSoleKeyPackets();
    onPacket(PACKET.put, PutPadlockMessage, (data: PutPadlockMessage, sender: Character) => {
        if (!isForPlayer(data) || typeof sender?.MemberNumber !== "number") return;
        if (!modStorage.padlock.enabled || restoreCooldown.active) return;
        if (!canPutPadlockOn(sender, Player)) return;
        const groups = (data.groupNames ?? [data.groupName]).filter((group) => !playerLocks()[group]);
        if (groups.length > 0) expectRemotePadlocks(groups, sender.MemberNumber);
    });

    onPacket(PACKET.update, UpdatePadlockMessage, async (data: UpdatePadlockMessage, sender: Character) => {
        if (!isForPlayer(data)) return;
        const result = await validatePlayerUpdate(sender, data.config, data.groupName);
        if (!result.valid) {
            logger.warn("Ignored unauthorized padlock update from", sender.MemberNumber);
            return;
        }
        const changed = await applyPlayerUpdate(data.groupName, result.data, sender.MemberNumber!);
        if (result.soleKeyConsent) askSoleKeyConsent(sender, [data.groupName]);
        if (changed.length > 0) announceConfigChange(sender);
    });

    onPacket(PACKET.sync, SyncPadlocksMessage, async (data: SyncPadlocksMessage, sender: Character) => {
        if (!isForPlayer(data)) return;
        const { consent, changed } = await syncPlayerPadlocks(sender, data.groupNames, data.settings, data.inheritCombinationFrom);
        if (consent.length > 0) askSoleKeyConsent(sender, consent);
        if (changed) announceConfigChange(sender);
    });

    onPacket(PACKET.remove, CombinationMessage, async (data: CombinationMessage, sender: Character) => {
        if (!isForPlayer(data) || typeof sender?.MemberNumber !== "number" || !InventoryGet(Player, data.groupName)) return;
        if ((await checkPlayerCombination(sender.MemberNumber, data.groupName, data.combination)) === "ok") {
            unlockPlayerPadlock(data.groupName, { kind: "unlocked_combination", by: sender.MemberNumber }, combinationUnlockMessage(sender));
        }
    });

    onPacket(PACKET.verify, VerifyCombinationMessage, async (data: VerifyCombinationMessage, sender: Character) => {
        if (!isForPlayer(data) || typeof sender?.MemberNumber !== "number") return;
        const result = await checkPlayerCombination(sender.MemberNumber, data.groupName, data.combination);
        sendPacket<CombinationResultMessage>(PACKET.verifyResult, { nonce: data.nonce, result }, sender.MemberNumber);
    });

    onPacket(PACKET.verifyResult, CombinationResultMessage, (data: CombinationResultMessage, sender: Character) => {
        const pending = pendingVerifications.get(data.nonce);
        if (!pending || pending.target !== sender?.MemberNumber) return;
        pendingVerifications.delete(data.nonce);
        clearTimeout(pending.timer);
        pending.resolve(data.result);
    });
}

const pendingVerifications = new Map<string, {
    target: number
    timer: ReturnType<typeof setTimeout>
    resolve: (result: CombinationCheck | "error") => void
}>();

export function sendPutPadlock(target: Character, group: Group): void {
    sendPacket<PutPadlockMessage>(PACKET.put, { groupName: group, targetMemberNumber: target.MemberNumber! }, target.MemberNumber);
}

export function sendPutPadlocks(target: Character, groups: Group[]): void {
    if (groups.length === 0) return;
    sendPacket<PutPadlockMessage>(PACKET.put, { groupName: groups[0]!, groupNames: groups, targetMemberNumber: target.MemberNumber! }, target.MemberNumber);
}

export function sendPadlockUpdate(target: Character, group: Group, config: PadlockUpdateDto): void {
    noteOwnAction(target.MemberNumber, true);
    sendPacket<UpdatePadlockMessage>(PACKET.update, { groupName: group, config, targetMemberNumber: target.MemberNumber! }, target.MemberNumber);
}

export function sendPadlockSync(target: Character, groups: Group[], settings: PadlockUpdateDto, inheritCombinationFrom?: Group): void {
    noteOwnAction(target.MemberNumber, true);
    sendPacket<SyncPadlocksMessage>(PACKET.sync, { groupNames: groups, settings, inheritCombinationFrom, targetMemberNumber: target.MemberNumber! }, target.MemberNumber);
}

export function sendRemovePadlock(target: Character, group: Group, combination: string): void {
    noteOwnAction(target.MemberNumber, true);
    sendPacket<CombinationMessage>(PACKET.remove, { groupName: group, combination, targetMemberNumber: target.MemberNumber! }, target.MemberNumber);
}

export function requestCombinationCheck(target: Character, group: Group, combination: string): Promise<CombinationCheck | "error"> {
    const memberNumber = target.MemberNumber;
    if (typeof memberNumber !== "number") return Promise.resolve("error");
    const nonce = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            pendingVerifications.delete(nonce);
            resolve("error");
        }, 6000);
        pendingVerifications.set(nonce, { target: memberNumber, timer, resolve });
        sendPacket<VerifyCombinationMessage>(PACKET.verify, {
            groupName: group, combination, nonce, targetMemberNumber: memberNumber
        }, memberNumber);
    });
}
