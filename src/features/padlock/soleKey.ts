/**
 * Single key requests. A friend or closer turns a padlock's single key on directly; anyone
 * else only asks, and the wearer accepts or refuses in a popup.
 */
import { t } from "@/i18n";
import { itemDisplayName, nickname } from "@/sdk/characters";
import { onPacket, sendAction, sendPacket } from "@/sdk/messaging";
import { showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { applyPlayerUpdate } from "./actions";
import { SoleKeyAnswerMessage } from "./dto";
import { getPadlockSettings, playerLocks } from "./registry";

type Group = AssetGroupItemName;
type Answer = SoleKeyAnswerMessage["answer"];

const PACKET = "soleKeyAnswer";

/** Senders whose request is on screen right now. */
const open = new Set<number>();
/** Padlocks whose request the wearer refused: the same sender is not asked again for them. */
const refused = new Set<string>();

const padlockId = (sender: number, group: Group) => `${sender}:${group}:${playerLocks()[group]?.placedAt ?? ""}`;

/** The sender still applied this very padlock, and the single key is still off. */
function stillAsked(sender: number, group: Group, id: string): boolean {
    const entry = playerLocks()[group];
    return !!entry && entry.owner === sender && padlockId(sender, group) === id && !getPadlockSettings(Player, group)?.soleKey;
}

function answer(target: number, value: Answer): void {
    sendPacket<SoleKeyAnswerMessage>(PACKET, { answer: value, targetMemberNumber: target }, target);
}

/** Asks the wearer (the player) whether `sender` may hold the only key to `groups`. */
export function askSoleKeyConsent(sender: Character, groups: readonly Group[]): void {
    const member = sender.MemberNumber;
    if (typeof member !== "number" || member === Player.MemberNumber) return;
    const asked = groups.filter((group) => !refused.has(padlockId(member, group)) && stillAsked(member, group, padlockId(member, group)));
    if (asked.length === 0) {
        answer(member, "refused");
        return;
    }
    if (open.has(member)) return;
    open.add(member);
    const ids = new Map(asked.map((group) => [group, padlockId(member, group)]));
    const items = asked.map((group) => {
        const item = InventoryGet(Player, group);
        return item ? itemDisplayName(item) : group;
    }).join(", ");
    answer(member, "pending");

    const finish = (accepted: boolean, remember: boolean) => {
        open.delete(member);
        if (!accepted) {
            if (remember) for (const id of ids.values()) refused.add(id);
            answer(member, "refused");
            return;
        }
        void accept(sender, ids);
    };
    showModal({
        title: t("sole_key.request_title"),
        body: [t("sole_key.request", { name: `${nickname(sender)} (${member})`, items })],
        buttons: [
            { text: t("sole_key.refuse"), variant: "secondary", onClick: () => finish(false, true) },
            { text: t("sole_key.accept"), onClick: () => finish(true, false) }
        ],
        onDismiss: () => finish(false, false)
    });
}

async function accept(sender: Character, ids: Map<Group, string>): Promise<void> {
    const member = sender.MemberNumber!;
    let done = false;
    for (const [group, id] of ids) {
        // The padlock may have changed while the popup was open.
        if (!stillAsked(member, group, id)) continue;
        await applyPlayerUpdate(group, { soleKey: true }, member);
        done = true;
    }
    answer(member, done ? "accepted" : "refused");
    if (done) sendAction(`${nickname(Player)} gives ${nickname(sender)} the only key`);
}

/** Toasts the wearer's answer on the side of whoever asked. */
export function registerSoleKeyPackets(): void {
    onPacket(PACKET, SoleKeyAnswerMessage, (data: SoleKeyAnswerMessage, wearer: Character) => {
        if (data.targetMemberNumber !== Player.MemberNumber || !wearer) return;
        const name = nickname(wearer);
        if (data.answer === "pending") toasts.info({ message: t("sole_key.pending", { name }), duration: 5000 });
        else if (data.answer === "accepted") toasts.success({ message: t("sole_key.accepted", { name }), duration: 5000 });
        else toasts.error({ message: t("sole_key.refused", { name }), duration: 5000 });
    });
}
