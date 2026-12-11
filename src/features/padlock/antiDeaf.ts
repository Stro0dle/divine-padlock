/** Others allow or refuse the wearer's anti deafen: the owner directly, anyone the role lets in with her consent. */
import { antiDeafPermission } from "@/core/antiDeaf";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onPacket, onRequest, request, sendPacket } from "@/sdk/messaging";
import { closeModal, showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { playerSettingsLocked } from "./ownerSettings";
import { relationshipWithPlayer } from "./relations";

const REQUEST = "antiDeaf";
const ANSWER_PACKET = "antiDeafAnswer";
/** The popup closes earlier, so a late accept never lands after the requester gave up. */
const ANSWER_MS = 90_000;
const POPUP_MS = ANSWER_MS - 10_000;

type Answer = { result: "ok" | "pending" | "refused" };

function apply(off: boolean, name: string): void {
    if (off) modStorage.padlock.antiDeafOff = true;
    else delete modStorage.padlock.antiDeafOff;
    saveStorage();
    toasts.info({ message: t(off ? "anti_deaf.changed_off" : "anti_deaf.changed_on", { name }), duration: 5000 });
}

/** Senders with a request on screen. */
const asking = new Set<number>();

function askConsent(from: Character, off: boolean): Promise<boolean> {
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
            title: t("anti_deaf.title"),
            body: [t(off ? "anti_deaf.request_off" : "anti_deaf.request_on", { name: `${nickname(from)} (${from.MemberNumber})` })],
            buttons: [
                { text: t("collar_lock.refuse"), variant: "secondary", onClick: () => finish(false) },
                { text: t("collar_lock.accept"), onClick: () => finish(true) }
            ],
            onDismiss: () => finish(false)
        });
    });
}

function registerRequests(): void {
    onRequest<{ off?: unknown }>(REQUEST, null, (data, sender): Answer => {
        const off = data?.off;
        const member = sender.memberNumber;
        if (typeof off !== "boolean" || off === (modStorage.padlock.antiDeafOff === true)) return { result: "refused" };
        const permission = antiDeafPermission(modStorage.padlock.antiDeafRole, relationshipWithPlayer(member));
        if (permission === "direct") {
            apply(off, sender.name);
            return { result: "ok" };
        }
        const other = sender.character;
        if (permission === "denied" || playerSettingsLocked() || !other || asking.has(member)) return { result: "refused" };
        asking.add(member);
        void askConsent(other, off).finally(() => asking.delete(member)).then((accepted) => {
            const allowed = accepted && !playerSettingsLocked() &&
                antiDeafPermission(modStorage.padlock.antiDeafRole, relationshipWithPlayer(member)) !== "denied";
            if (allowed) apply(off, nickname(other));
            sendPacket(ANSWER_PACKET, { off, accepted: allowed }, member);
        });
        return { result: "pending" };
    });
}

/** Requests sent by the player, waiting for the wearer. */
const waiting = new Map<number, { off: boolean; deadline: number; resolve: (accepted: boolean) => void }>();

function waitForAnswer(member: number, off: boolean): Promise<boolean> {
    waiting.get(member)?.resolve(false);
    return new Promise((resolve) => {
        const deadline = Date.now() + ANSWER_MS;
        waiting.set(member, { off, deadline, resolve });
        setTimeout(() => {
            if (waiting.get(member)?.deadline !== deadline) return;
            waiting.delete(member);
            resolve(false);
        }, ANSWER_MS);
    });
}

/** `off`: refuse the anti deafen. */
export async function sendAntiDeaf(target: number, off: boolean): Promise<boolean> {
    const other = findCharacter(target);
    if (!other) return false;
    const name = nickname(other);
    const answer = waitForAnswer(target, off);
    const response = await request<{ result?: unknown }>(REQUEST, { target, data: { off }, timeoutMs: 8000 });
    const result = response.ok ? response.data?.result : undefined;
    if (result !== "pending") {
        waiting.get(target)?.resolve(false);
        waiting.delete(target);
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

export function registerAntiDeaf(): void {
    registerRequests();
    onPacket<{ off?: unknown; accepted?: unknown }>(ANSWER_PACKET, null, (data, sender) => {
        const member = sender?.MemberNumber;
        const entry = typeof member === "number" ? waiting.get(member) : undefined;
        if (!entry || data?.off !== entry.off) return;
        waiting.delete(member!);
        entry.resolve(data.accepted === true && Date.now() <= entry.deadline);
    });
}
