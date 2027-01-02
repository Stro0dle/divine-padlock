import { t } from "@/i18n";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { onPacket, sendPacket } from "@/sdk/messaging";
import { showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { announceOnce } from "../announce";
import { applyPlayerUpdate } from "../network/actions";
import { SoleKeyAnswerMessage } from "../dto";
import { getPadlockSettings, playerLocks } from "../registry";

type Group = AssetGroupItemName;
type Answer = SoleKeyAnswerMessage["answer"];

const PACKET = "soleKeyAnswer";
const ANSWER_MINUTES = 10;

const open = new Set<number>();
const lastAnswers = new Map<number, { accepted: boolean; at: number }>();

function recentAnswer(member: number): { accepted: boolean; minutesLeft: number } | null {
    const last = lastAnswers.get(member);
    if (!last) return null;
    const minutesLeft = Math.ceil(ANSWER_MINUTES - (performance.now() - last.at) / 60_000);
    return minutesLeft > 0 ? { accepted: last.accepted, minutesLeft } : null;
}

const padlockId = (sender: number, group: Group) => `${sender}:${group}:${playerLocks()[group]?.placedAt ?? ""}`;

function stillAsked(sender: number, group: Group, id: string): boolean {
    const entry = playerLocks()[group];
    return !!entry && entry.owner === sender && padlockId(sender, group) === id && !getPadlockSettings(Player, group)?.soleKey;
}

function answer(target: number, value: Answer, waitMinutes?: number): void {
    sendPacket<SoleKeyAnswerMessage>(PACKET, { answer: value, waitMinutes, targetMemberNumber: target }, target);
}

export function askSoleKeyConsent(sender: Character, groups: readonly Group[]): void {
    const member = sender.MemberNumber;
    if (typeof member !== "number" || member === Player.MemberNumber) return;
    const asked = groups.filter((group) => stillAsked(member, group, padlockId(member, group)));
    if (asked.length === 0) {
        answer(member, "refused");
        return;
    }
    if (open.has(member)) return;
    const ids = new Map(asked.map((group) => [group, padlockId(member, group)]));
    const recent = recentAnswer(member);
    if (recent?.accepted) return void accept(sender, ids);
    if (recent) return answer(member, "refused", recent.minutesLeft);
    open.add(member);
    const items = asked.map((group) => {
        const item = InventoryGet(Player, group);
        return item ? itemDisplayName(item) : group;
    }).join(", ");
    answer(member, "pending");

    const reply = (accepted: boolean) => {
        open.delete(member);
        lastAnswers.set(member, { accepted, at: performance.now() });
        if (accepted) void accept(sender, ids);
        else answer(member, "refused", ANSWER_MINUTES);
    };
    showModal({
        title: t("sole_key.request_title"),
        body: [t("sole_key.request", { name: `${nickname(sender)} (${member})`, items }), t("sole_key.request_grace", { minutes: String(ANSWER_MINUTES) })],
        buttons: [
            { text: t("sole_key.refuse"), variant: "secondary", onClick: () => reply(false) },
            { text: t("sole_key.accept"), onClick: () => reply(true) }
        ],
        onDismiss: () => {
            open.delete(member);
            answer(member, "refused");
        }
    });
}

async function accept(sender: Character, ids: Map<Group, string>): Promise<void> {
    const member = sender.MemberNumber!;
    let done = false;
    for (const [group, id] of ids) {
        if (!stillAsked(member, group, id)) continue;
        await applyPlayerUpdate(group, { soleKey: true });
        done = true;
    }
    answer(member, done ? "accepted" : "refused");
    if (done) announceOnce(t("room.sole_key_given", { name: nickname(Player), holder: nickname(sender) }));
}

export function registerSoleKeyPackets(): void {
    onPacket(PACKET, SoleKeyAnswerMessage, (data: SoleKeyAnswerMessage, wearer: Character) => {
        if (data.targetMemberNumber !== Player.MemberNumber || !wearer) return;
        const name = nickname(wearer);
        if (data.answer === "pending") toasts.info({ message: t("sole_key.pending", { name }), duration: 5000 });
        else if (data.answer === "accepted") toasts.success({ message: t("sole_key.accepted", { name }), duration: 5000 });
        else if (data.waitMinutes) toasts.error({ message: t("sole_key.refused_wait", { name, minutes: String(data.waitMinutes) }), duration: 7000 });
        else toasts.error({ message: t("sole_key.refused", { name }), duration: 5000 });
    });
}
