import { blockedByOther, setBlock } from "@/core/antiDeaf";
import { interactionsPermission, isInteractionLevel, someoneCanInteract } from "@/core/interactions";
import { setAllowedInteractions } from "@/features/allowedInteractions";
import { t } from "@/i18n";
import { memberName, nickname } from "@/sdk/characters";
import { hookOptional, HookPriority } from "@/sdk/hooks";
import { onPacket, onRequest, sendPacket } from "@/sdk/messaging";
import { pulse } from "@/sdk/pulse";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { chatNotice } from "../chatNotice";
import { relationshipWithPlayer, wearerLockState } from "../relations";
import { askConsent, pendingAnswers, requestConsent } from "./consent";
import { playerSettingsLocked } from "./ownerSettings";

const REQUEST = "interactionLevel";
const ANSWER = "interactionLevelAnswer";

const levelLabel = (level: AllowedInteractions) => t(`settings.allowed_interactions.levels.${level}`);
const answers = pendingAnswers<string, AllowedInteractions>();
const asking = new Set<number>();

export const playerInteractionsLocked = (): boolean => modStorage.padlock.interactionsLocked === true || playerSettingsLocked();

export const playerCanLockInteractions = (): boolean => someoneCanInteract(Player.AllowedInteractions, wearerLockState(Player));

function rememberLevel(level: AllowedInteractions | undefined): void {
    if (modStorage.padlock.lockedInteractions === level) return;
    if (level === undefined) delete modStorage.padlock.lockedInteractions;
    else modStorage.padlock.lockedInteractions = level;
    saveStorage();
}

function lockNotice(): string {
    const { settingsLockedBy, settingsLockedByName } = modStorage.padlock;
    if (playerSettingsLocked()) return t("owner_settings.wearer_locked", { name: memberName(settingsLockedBy!, settingsLockedByName) });
    const blocker = blockedByOther(modStorage.padlock, "interactions", Player.MemberNumber!);
    return blocker ? t("settings.padlock.strict_status_locked", { name: blocker.name }) : t("lock_interactions.locked");
}

export function keepLockedInteractions(): void {
    const { padlock } = modStorage;
    const level = padlock.lockedInteractions ?? Player.AllowedInteractions;
    if (padlock.interactionsLocked && !someoneCanInteract(level, wearerLockState(Player))) {
        setBlock(padlock, "interactions", false);
        saveStorage();
    }
    if (!playerInteractionsLocked()) return rememberLevel(undefined);
    rememberLevel(level);
    if (Player.AllowedInteractions === level) return;
    setAllowedInteractions(level);
    toasts.error({ message: lockNotice(), duration: 5000 });
}

function applyLevel(level: AllowedInteractions, name: string): void {
    if (playerInteractionsLocked()) rememberLevel(level);
    setAllowedInteractions(level);
    chatNotice(t("owner_settings.changed", { name, option: t("settings.allowed_interactions.name"), value: levelLabel(level) }));
}

const permissionOf = (member: number, level: AllowedInteractions) =>
    interactionsPermission(modStorage.padlock, member, relationshipWithPlayer(member), Player.AllowedInteractions, level);

async function askLevel(from: Character, level: AllowedInteractions): Promise<void> {
    const member = from.MemberNumber!;
    asking.add(member);
    const name = `${nickname(from)} (${member})`;
    const accepted = await askConsent(t("lock_interactions.title"), t("lock_interactions.request_level", { name, level: levelLabel(level) }));
    asking.delete(member);
    const allowed = accepted && !playerSettingsLocked() && permissionOf(member, level) !== "denied";
    if (allowed) applyLevel(level, nickname(from));
    sendPacket(ANSWER, { level, accepted: allowed }, member);
}

export function sendInteractionLevel(target: number, level: AllowedInteractions): Promise<boolean> {
    return requestConsent({ name: REQUEST, target, data: { level }, answers, key: String(target), value: level });
}

function registerLevelRequests(): void {
    onRequest<{ level?: unknown }>(REQUEST, null, (data, sender) => {
        const level = data?.level;
        const member = sender.memberNumber;
        if (!isInteractionLevel(level)) return { result: "refused" };
        const permission = permissionOf(member, level);
        if (permission === "direct") {
            applyLevel(level, sender.name);
            return { result: "ok" };
        }
        if (permission === "denied" || playerSettingsLocked() || !sender.character || asking.has(member)) return { result: "refused" };
        void askLevel(sender.character, level);
        return { result: "pending" };
    });
    onPacket<{ level?: unknown; accepted?: unknown }>(ANSWER, null, (data, sender) => answers.settle(String(sender.MemberNumber), data?.level, data?.accepted));
}

export function registerInteractionsLock(): void {
    hookOptional("ChatRoomSafewordRevert", HookPriority.OBSERVE, (args, next) => {
        const before = Player.AllowedInteractions;
        next(args);
        if (Player.AllowedInteractions !== before && playerInteractionsLocked()) rememberLevel(Player.AllowedInteractions);
    });
    registerLevelRequests();
    pulse(keepLockedInteractions, 1_000);
}
