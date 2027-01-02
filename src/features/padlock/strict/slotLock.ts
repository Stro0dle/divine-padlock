import { antiDeafPermission, type Blocker } from "@/core/antiDeaf";
import { changedSlotLock, onlyReleasesSlots, sanitizeSlotTerms, type SlotTerms } from "@/core/slotLock";
import { t } from "@/i18n";
import { nickname } from "@/sdk/characters";
import { onPacket, onRequest, sendPacket } from "@/sdk/messaging";
import { modStorage, saveStorage } from "@/storage";
import { timerSummary } from "@/ui/components/timerLabels";
import { chatNotice } from "../chatNotice";
import { playerLockGroups } from "../registry";
import { slotNames } from "../slotNames";
import { relationshipWithPlayer } from "../relations";
import { askConsent, pendingAnswers, requestConsent } from "./consent";
import { playerSettingsLocked } from "./ownerSettings";

type Group = AssetGroupItemName;

const REQUEST = "lockSlots";
const ANSWER = "lockSlotsAnswer";

const answers = pendingAnswers<string, string>();
const asking = new Set<number>();

function describeSlots({ groups, timers }: SlotTerms): string {
    if (!timers && !modStorage.padlock.slotLock?.timers) return slotNames(groups);
    const byTimer = new Map<string, Group[]>();
    for (const group of groups) {
        const timer = timers?.[group] ?? {};
        const summary = timerSummary(timer, !!timer.hideTimer);
        byTimer.set(summary, [...(byTimer.get(summary) ?? []), group]);
    }
    return [...byTimer].map(([summary, same]) => `${slotNames(same)} (${summary})`).join("; ") || "—";
}

export function playerSlotsLocked(): boolean {
    const { slotLock } = modStorage.padlock;
    if (playerSettingsLocked()) return true;
    return !!slotLock && (playerLockGroups().length > 0 || (!!slotLock.by && slotLock.by.member !== Player.MemberNumber));
}

export function setPlayerSlots(terms: SlotTerms, by?: Blocker): void {
    const { padlock } = modStorage;
    const next = changedSlotLock(padlock.slotLock, terms, by);
    const notice = by && t("lock_slots.changed", { name: by.name, slots: describeSlots(terms) });
    if (next) padlock.slotLock = next;
    else delete padlock.slotLock;
    saveStorage();
    if (notice) chatNotice(notice);
}

const permissionOf = (member: number) => antiDeafPermission(modStorage.padlock.changesRole, relationshipWithPlayer(member));

async function askSlots(from: Character, terms: SlotTerms): Promise<void> {
    const member = from.MemberNumber!;
    asking.add(member);
    const name = `${nickname(from)} (${member})`;
    const accepted = await askConsent(t("lock_slots.name"), t("lock_slots.request", { name, slots: describeSlots(terms) }));
    asking.delete(member);
    const allowed = accepted && !playerSettingsLocked() && permissionOf(member) !== "denied";
    if (allowed) setPlayerSlots(terms, { member, name: nickname(from) });
    sendPacket(ANSWER, { slots: terms.groups.join(), accepted: allowed }, member);
}

export function sendSlots(target: number, terms: SlotTerms): Promise<boolean> {
    return requestConsent({ name: REQUEST, target, data: terms, answers, key: String(target), value: terms.groups.join() });
}

export function registerSlotLock(): void {
    onRequest<{ [key in keyof SlotTerms]?: unknown }>(REQUEST, null, (data, sender) => {
        const member = sender.memberNumber;
        if (!Array.isArray(data?.groups)) return { result: "refused" };
        const terms = sanitizeSlotTerms(data);
        const permission = permissionOf(member);
        if (terms.groups.length !== data.groups.length || permission === "denied") return { result: "refused" };
        if (permission === "direct" || (!playerSettingsLocked() && onlyReleasesSlots(modStorage.padlock.slotLock, terms))) {
            setPlayerSlots(terms, { member, name: sender.name });
            return { result: "ok" };
        }
        if (playerSettingsLocked() || !sender.character || asking.has(member)) return { result: "refused" };
        void askSlots(sender.character, terms);
        return { result: "pending" };
    });
    onPacket<{ slots?: unknown; accepted?: unknown }>(ANSWER, null, (data, sender) => answers.settle(String(sender.MemberNumber), data?.slots, data?.accepted));
}
