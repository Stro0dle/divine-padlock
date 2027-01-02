import { t } from "@/i18n";
import { memberName, nickname } from "@/sdk/characters";
import { toasts } from "@/sdk/ui/toasts";
import { storageOf } from "@/storage";

export type ExplainedBlock = "removal" | "cloth" | "slots";

const OPTION_NAMES: Record<ExplainedBlock, string> = { removal: "block_item_removal.block", cloth: "block_cloth_changes.block", slots: "lock_slots.name" };
const GAP_MS = 2_000;
let lastShown = -GAP_MS;

function blockMessage(kind: ExplainedBlock, wearer: Character): string {
    const option = t(OPTION_NAMES[kind]);
    const name = nickname(wearer);
    const padlock = storageOf(wearer)?.padlock;
    const setter = kind === "slots" ? padlock?.slotLock?.by : padlock?.blockedBy?.[kind];
    const by = setter && setter.member !== wearer.MemberNumber ? memberName(setter.member, setter.name) : undefined;
    if (wearer.IsPlayer()) return by ? t("blocked_by.own_by", { option, name: by }) : t("blocked_by.own", { option });
    return by ? t("blocked_by.other_by", { option, name, by }) : t("blocked_by.other", { option, name });
}

export function explainBlock(kind: ExplainedBlock, wearer: Character = Player): void {
    if (performance.now() - lastShown < GAP_MS) return;
    lastShown = performance.now();
    toasts.error({ message: blockMessage(kind, wearer), duration: 7000 });
}
