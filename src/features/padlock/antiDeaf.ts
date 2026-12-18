import { antiDeafPermission, setBlock, type BlockKind } from "@/core/antiDeaf";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onPacket, onRequest, request, sendPacket } from "@/sdk/messaging";
import { closeModal, showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { chatNotice } from "./chatNotice";
import { modStorage, saveStorage } from "@/storage";
import { playerSettingsLocked } from "./ownerSettings";
import { relationshipWithPlayer } from "./relations";

export type AntiKind = BlockKind;

const KINDS = {
    garble: { request: "antiGarble", answer: "antiGarbleAnswer", flag: "antiGarbleOff", role: "antiGarbleRole", texts: "anti_garble" },
    deaf: { request: "antiDeaf", answer: "antiDeafAnswer", flag: "antiDeafOff", role: "antiDeafRole", texts: "anti_deaf" },
    deafOoc: { request: "deafOoc", answer: "deafOocAnswer", flag: "deafOocOff", role: "antiDeafRole", texts: "deaf_ooc" },
    bcx: { request: "blockBcx", answer: "blockBcxAnswer", flag: "bcxOff", role: "bcxRole", texts: "block_bcx" }
} as const;

const ANSWER_MS = 90_000;
const POPUP_MS = ANSWER_MS - 10_000;

type Answer = { result: "ok" | "pending" | "refused" };

const isOff = (kind: AntiKind) => modStorage.padlock[KINDS[kind].flag] === true;
const permissionOf = (kind: AntiKind, member: number) => antiDeafPermission(modStorage.padlock[KINDS[kind].role], relationshipWithPlayer(member));

function apply(kind: AntiKind, off: boolean, member: number, name: string): void {
    setBlock(modStorage.padlock, kind, off, { member, name });
    saveStorage();
    chatNotice(t(`${KINDS[kind].texts}.${off ? "changed_off" : "changed_on"}`, { name }));
}

const asking = new Set<string>();

function askConsent(kind: AntiKind, from: Character): Promise<boolean> {
    return new Promise((resolve) => {
        let answered = false;
        const finish = (accepted: boolean) => {
            if (answered) return;
            answered = true;
            clearTimeout(timer);
            resolve(accepted);
        };
        const timer = setTimeout(() => {
            if (!answered) closeModal();
        }, POPUP_MS);
        showModal({
            title: t(`${KINDS[kind].texts}.title`),
            body: [t(`${KINDS[kind].texts}.request_off`, { name: `${nickname(from)} (${from.MemberNumber})` })],
            buttons: [
                { text: t("collar_lock.refuse"), variant: "secondary", onClick: () => finish(false) },
                { text: t("collar_lock.accept"), onClick: () => finish(true) }
            ],
            onDismiss: () => finish(false)
        });
    });
}

function registerRequests(kind: AntiKind): void {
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
        void askConsent(kind, other).finally(() => asking.delete(key)).then((accepted) => {
            const allowed = accepted && !playerSettingsLocked() && permissionOf(kind, member) !== "denied";
            if (allowed) apply(kind, off, member, nickname(other));
            sendPacket(KINDS[kind].answer, { off, accepted: allowed }, member);
        });
        return { result: "pending" };
    });
}

const waiting = new Map<string, { off: boolean; deadline: number; resolve: (accepted: boolean) => void }>();

function waitForAnswer(key: string, off: boolean): Promise<boolean> {
    waiting.get(key)?.resolve(false);
    return new Promise((resolve) => {
        const deadline = Date.now() + ANSWER_MS;
        waiting.set(key, { off, deadline, resolve });
        setTimeout(() => {
            if (waiting.get(key)?.deadline !== deadline) return;
            waiting.delete(key);
            resolve(false);
        }, ANSWER_MS);
    });
}

export async function sendAntiSwitch(kind: AntiKind, target: number, off: boolean): Promise<boolean> {
    const other = findCharacter(target);
    if (!other) return false;
    const name = nickname(other);
    const key = `${kind}:${target}`;
    const answer = waitForAnswer(key, off);
    const response = await request<{ result?: unknown }>(KINDS[kind].request, { target, data: { off }, timeoutMs: 8000 });
    const result = response.ok ? response.data?.result : undefined;
    if (result !== "pending") {
        waiting.get(key)?.resolve(false);
        waiting.delete(key);
    }
    if (result === "ok") return true;
    if (result !== "pending") {
        toasts.error({ message: t(response.ok ? "collar_lock.refused" : "collar_lock.no_answer", { name }), duration: 6000 });
        return false;
    }
    toasts.info({ message: t("collar_lock.pending", { name }), duration: 5000 });
    if (!(await answer)) {
        toasts.error({ message: t("collar_lock.refused", { name }), duration: 6000 });
        return false;
    }
    toasts.success({ message: t("anti_deaf.done"), duration: 4000 });
    return true;
}

export function registerAntiSwitches(): void {
    for (const kind of Object.keys(KINDS) as AntiKind[]) {
        registerRequests(kind);
        onPacket<{ off?: unknown; accepted?: unknown }>(KINDS[kind].answer, null, (data, sender) => {
            const member = sender?.MemberNumber;
            const key = `${kind}:${member}`;
            const entry = typeof member === "number" ? waiting.get(key) : undefined;
            if (!entry || data?.off !== entry.off) return;
            waiting.delete(key);
            entry.resolve(data.accepted === true && Date.now() <= entry.deadline);
        });
    }
}
