import { antiDeafPermission, setBlock, type AntiDeafPermission, type BlockKind } from "@/core/antiDeaf";
import { interactionsPermission } from "@/core/interactions";
import { t } from "@/i18n";
import { nickname } from "@/sdk/characters";
import { onPacket, onRequest, sendPacket } from "@/sdk/messaging";
import { modStorage, saveStorage } from "@/storage";
import { chatNotice } from "../chatNotice";
import { askConsent, pendingAnswers, requestConsent } from "./consent";
import { playerSettingsLocked } from "./ownerSettings";
import { relationshipWithPlayer } from "../relations";

const KINDS = {
    friends: { request: "hideFriends", answer: "hideFriendsAnswer", flag: "hideFriends", role: "hideFriendsRole", texts: "hide_friends" },
    garble: { request: "antiGarble", answer: "antiGarbleAnswer", flag: "antiGarbleOff", role: "antiGarbleRole", texts: "anti_garble" },
    deaf: { request: "antiDeaf", answer: "antiDeafAnswer", flag: "antiDeafOff", role: "antiDeafRole", texts: "anti_deaf" },
    deafOoc: { request: "deafOoc", answer: "deafOocAnswer", flag: "deafOocOff", role: "antiDeafRole", texts: "deaf_ooc" },
    bcx: { request: "blockBcx", answer: "blockBcxAnswer", flag: "bcxOff", role: "bcxRole", texts: "block_bcx" },
    removal: { request: "blockItemRemoval", answer: "blockItemRemovalAnswer", flag: "itemRemovalOff", role: "changesRole", texts: "block_item_removal" },
    cloth: { request: "blockClothChanges", answer: "blockClothChangesAnswer", flag: "clothChangesOff", role: "changesRole", texts: "block_cloth_changes" },
    interactions: { request: "lockInteractions", answer: "lockInteractionsAnswer", flag: "interactionsLocked", role: "interactionsRole", texts: "lock_interactions" }
} as const;

type Answer = { result: "ok" | "pending" | "refused" };

const isOff = (kind: BlockKind) => modStorage.padlock[KINDS[kind].flag] === true;
function permissionOf(kind: BlockKind, member: number): AntiDeafPermission {
    const relationship = relationshipWithPlayer(member);
    if (kind === "interactions") return interactionsPermission(modStorage.padlock, member, relationship, Player.AllowedInteractions);
    return antiDeafPermission(modStorage.padlock[KINDS[kind].role], relationship);
}

function apply(kind: BlockKind, off: boolean, member: number, name: string): void {
    setBlock(modStorage.padlock, kind, off, { member, name });
    saveStorage();
    chatNotice(t(`${KINDS[kind].texts}.${off ? "changed_off" : "changed_on"}`, { name }));
}

const asking = new Set<string>();
const answers = pendingAnswers<string, boolean>();

function askOff(kind: BlockKind, from: Character): Promise<boolean> {
    const texts = KINDS[kind].texts;
    return askConsent(t(`${texts}.title`), t(`${texts}.request_off`, { name: `${nickname(from)} (${from.MemberNumber})` }));
}

function registerRequests(kind: BlockKind): void {
    onRequest<{ off?: unknown }>(KINDS[kind].request, null, (data, sender): Answer => {
        const off = data?.off;
        const member = sender.memberNumber;
        if (typeof off !== "boolean" || off === isOff(kind)) return { result: "refused" };
        const permission = permissionOf(kind, member);
        if (permission === "direct" || (!off && permission === "consent" && !playerSettingsLocked())) {
            apply(kind, off, member, sender.name);
            return { result: "ok" };
        }
        const other = sender.character;
        const key = `${kind}:${member}`;
        if (permission === "denied" || playerSettingsLocked() || !other || asking.has(key)) return { result: "refused" };
        asking.add(key);
        void askOff(kind, other).finally(() => asking.delete(key)).then((accepted) => {
            const allowed = accepted && !playerSettingsLocked() && permissionOf(kind, member) !== "denied";
            if (allowed) apply(kind, off, member, nickname(other));
            sendPacket(KINDS[kind].answer, { off, accepted: allowed }, member);
        });
        return { result: "pending" };
    });
}

export function sendAntiSwitch(kind: BlockKind, target: number, off: boolean): Promise<boolean> {
    return requestConsent({ name: KINDS[kind].request, target, data: { off }, answers, key: `${kind}:${target}`, value: off });
}

export function registerAntiSwitches(): void {
    for (const kind of Object.keys(KINDS) as BlockKind[]) {
        registerRequests(kind);
        onPacket<{ off?: unknown; accepted?: unknown }>(KINDS[kind].answer, null, (data, sender) => {
            const member = sender?.MemberNumber;
            if (typeof member === "number") answers.settle(`${kind}:${member}`, data?.off, data?.accepted);
        });
    }
}
