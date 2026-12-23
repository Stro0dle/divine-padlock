import { antiDeafPermission, setBlock, type BlockKind } from "@/core/antiDeaf";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onPacket, onRequest, request, sendPacket } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { chatNotice } from "../chatNotice";
import { askConsent, awaitAnswer, pendingAnswers } from "./consent";
import { playerSettingsLocked } from "./ownerSettings";
import { relationshipWithPlayer } from "../relations";

const KINDS = {
    garble: { request: "antiGarble", answer: "antiGarbleAnswer", flag: "antiGarbleOff", role: "antiGarbleRole", texts: "anti_garble" },
    deaf: { request: "antiDeaf", answer: "antiDeafAnswer", flag: "antiDeafOff", role: "antiDeafRole", texts: "anti_deaf" },
    deafOoc: { request: "deafOoc", answer: "deafOocAnswer", flag: "deafOocOff", role: "antiDeafRole", texts: "deaf_ooc" },
    bcx: { request: "blockBcx", answer: "blockBcxAnswer", flag: "bcxOff", role: "bcxRole", texts: "block_bcx" },
    items: { request: "blockItemChanges", answer: "blockItemChangesAnswer", flag: "itemChangesOff", role: "changesRole", texts: "block_item_changes" },
    removal: { request: "blockItemRemoval", answer: "blockItemRemovalAnswer", flag: "itemRemovalOff", role: "changesRole", texts: "block_item_removal" },
    cloth: { request: "blockClothChanges", answer: "blockClothChangesAnswer", flag: "clothChangesOff", role: "changesRole", texts: "block_cloth_changes" }
} as const;

type Answer = { result: "ok" | "pending" | "refused" };

const isOff = (kind: BlockKind) => modStorage.padlock[KINDS[kind].flag] === true;
const permissionOf = (kind: BlockKind, member: number) => antiDeafPermission(modStorage.padlock[KINDS[kind].role], relationshipWithPlayer(member));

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

export async function sendAntiSwitch(kind: BlockKind, target: number, off: boolean): Promise<boolean> {
    const other = findCharacter(target);
    if (!other) return false;
    const name = nickname(other);
    const key = `${kind}:${target}`;
    const answer = answers.wait(key, off);
    const response = await request<{ result?: unknown }>(KINDS[kind].request, { target, data: { off }, timeoutMs: 8000 });
    const result = response.ok ? response.data?.result : undefined;
    if (result !== "pending") answers.cancel(key);
    if (result === "ok") return true;
    if (result !== "pending") {
        toasts.error({ message: t(response.ok ? "collar_lock.refused" : "collar_lock.no_answer", { name }), duration: 6000 });
        return false;
    }
    if (!(await awaitAnswer(answer, name))) return false;
    toasts.success({ message: t("anti_deaf.done"), duration: 4000 });
    return true;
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
