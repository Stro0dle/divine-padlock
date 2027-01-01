import { antiDeafPermission, type Blocker } from "@/core/antiDeaf";
import { changedSlotLock, onlyReleasesSlots, sanitizeSlots } from "@/core/slotLock";
import { t } from "@/i18n";
import { nickname } from "@/sdk/characters";
import { onPacket, onRequest, sendPacket } from "@/sdk/messaging";
import { modStorage, saveStorage } from "@/storage";
import { chatNotice } from "../chatNotice";
import { playerLockGroups } from "../registry";
import { relationshipWithPlayer } from "../relations";
import { askConsent, pendingAnswers, requestConsent } from "./consent";
import { playerSettingsLocked } from "./ownerSettings";

type Group = AssetGroupItemName;

const REQUEST = "lockSlots";
const ANSWER = "lockSlotsAnswer";

const answers = pendingAnswers<string, string>();
const asking = new Set<number>();

export const slotNames = (groups: readonly Group[]): string =>
    groups.map((group) => AssetGroupGet(Player.AssetFamily, group)?.Description ?? group).join(", ") || "—";

export function playerSlotsLocked(): boolean {
    const { slotLock } = modStorage.padlock;
    if (playerSettingsLocked()) return true;
    return !!slotLock && (playerLockGroups().length > 0 || (!!slotLock.by && slotLock.by.member !== Player.MemberNumber));
}

export function setPlayerSlots(groups: Group[], by?: Blocker): void {
    const { padlock } = modStorage;
    const next = changedSlotLock(padlock.slotLock, groups, by);
    if (next) padlock.slotLock = next;
    else delete padlock.slotLock;
    saveStorage();
    if (by) chatNotice(t("lock_slots.changed", { name: by.name, slots: slotNames(groups) }));
}

const permissionOf = (member: number) => antiDeafPermission(modStorage.padlock.changesRole, relationshipWithPlayer(member));

async function askSlots(from: Character, groups: Group[]): Promise<void> {
    const member = from.MemberNumber!;
    asking.add(member);
    const name = `${nickname(from)} (${member})`;
    const accepted = await askConsent(t("lock_slots.name"), t("lock_slots.request", { name, slots: slotNames(groups) }));
    asking.delete(member);
    const allowed = accepted && !playerSettingsLocked() && permissionOf(member) !== "denied";
    if (allowed) setPlayerSlots(groups, { member, name: nickname(from) });
    sendPacket(ANSWER, { slots: groups.join(), accepted: allowed }, member);
}

export function sendSlots(target: number, groups: Group[]): Promise<boolean> {
    return requestConsent({ name: REQUEST, target, data: { groups }, answers, key: String(target), value: groups.join() });
}

export function registerSlotLock(): void {
    onRequest<{ groups?: unknown }>(REQUEST, null, (data, sender) => {
        const member = sender.memberNumber;
        if (!Array.isArray(data?.groups)) return { result: "refused" };
        const groups = sanitizeSlots(data.groups);
        const permission = permissionOf(member);
        if (groups.length !== data.groups.length || permission === "denied") return { result: "refused" };
        if (permission === "direct" || (!playerSettingsLocked() && onlyReleasesSlots(modStorage.padlock.slotLock, groups))) {
            setPlayerSlots(groups, { member, name: sender.name });
            return { result: "ok" };
        }
        if (playerSettingsLocked() || !sender.character || asking.has(member)) return { result: "refused" };
        void askSlots(sender.character, groups);
        return { result: "pending" };
    });
    onPacket<{ slots?: unknown; accepted?: unknown }>(ANSWER, null, (data, sender) => answers.settle(String(sender.MemberNumber), data?.slots, data?.accepted));
}
