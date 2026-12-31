import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { request } from "@/sdk/messaging";
import { closeModal, showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";

const ANSWER_MS = 90_000;
const POPUP_MS = ANSWER_MS - 10_000;

export function askConsent(title: string, body: string): Promise<boolean> {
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
            title,
            body: [body],
            buttons: [
                { text: t("collar_lock.refuse"), variant: "secondary", onClick: () => finish(false) },
                { text: t("collar_lock.accept"), onClick: () => finish(true) }
            ],
            onDismiss: () => finish(false)
        });
    });
}

export async function awaitAnswer(answer: Promise<boolean>, name: string): Promise<boolean> {
    toasts.info({ message: t("collar_lock.pending", { name }), duration: 5000 });
    if (await answer) return true;
    toasts.error({ message: t("collar_lock.refused", { name }), duration: 6000 });
    return false;
}

interface Pending<T> {
    value: T
    deadline: number
    resolve: (accepted: boolean) => void
}

export function pendingAnswers<K, T>() {
    const waiting = new Map<K, Pending<T>>();
    const expire = (key: K, deadline: number) => {
        const entry = waiting.get(key);
        if (entry?.deadline !== deadline) return;
        waiting.delete(key);
        entry.resolve(false);
    };
    return {
        wait(key: K, value: T): Promise<boolean> {
            waiting.get(key)?.resolve(false);
            const deadline = Date.now() + ANSWER_MS;
            const answer = new Promise<boolean>((resolve) => waiting.set(key, { value, deadline, resolve }));
            setTimeout(() => expire(key, deadline), ANSWER_MS);
            return answer;
        },
        cancel(key: K): void {
            waiting.get(key)?.resolve(false);
            waiting.delete(key);
        },
        settle(key: K, value: unknown, accepted: unknown): void {
            const entry = waiting.get(key);
            if (!entry || value !== entry.value) return;
            waiting.delete(key);
            entry.resolve(accepted === true && Date.now() <= entry.deadline);
        }
    };
}

interface ConsentRequest<T> {
    name: string
    target: number
    data: object
    answers: ReturnType<typeof pendingAnswers<string, T>>
    key: string
    value: T
}

export async function requestConsent<T>({ name, target, data, answers, key, value }: ConsentRequest<T>): Promise<boolean> {
    const other = findCharacter(target);
    if (!other) return false;
    const answer = answers.wait(key, value);
    const response = await request<{ result?: unknown }>(name, { target, data, timeoutMs: 8000 });
    const result = response.ok ? response.data?.result : undefined;
    if (result !== "pending") answers.cancel(key);
    if (result === "ok") return true;
    if (result !== "pending") {
        toasts.error({ message: t(response.ok ? "collar_lock.refused" : "collar_lock.no_answer", { name: nickname(other) }), duration: 6000 });
        return false;
    }
    if (!(await awaitAnswer(answer, nickname(other)))) return false;
    toasts.success({ message: t("anti_deaf.done"), duration: 4000 });
    return true;
}
