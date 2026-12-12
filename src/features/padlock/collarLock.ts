/** "Owner can't be changed": one side proposes, the other accepts, in the same room. Blocks the wearer's break and the owner's release. */
import { collarLockBinds } from "@/core/collarLock";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onPacket, onRequest, request, sendAction, sendPacket } from "@/sdk/messaging";
import { closeModal, showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, onRemoteStorage, saveStorage, schedulePersist, storageOf } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { logPadlockEvent } from "./eventLog";
import { playerCheatsBlocked } from "./registry";

const REQUEST = "collarLock";
const ANSWER_PACKET = "collarLockAnswer";
/** The popup closes earlier, so a late accept never lands after the proposer gave up. */
const ANSWER_MS = 90_000;
const POPUP_MS = ANSWER_MS - 10_000;

type Answer = { result: "pending" | "refused" };
const REFUSED: Answer = { result: "refused" };

const isFullOwnerOfPlayer = (member: number) => Player.IsOwnedByMemberNumber(member) && Player.IsFullyOwned();
const fullyOwnedByPlayer = (sub: Character | undefined): sub is Character => !!sub && sub.IsOwnedByCharacter(Player) && sub.IsFullyOwned();

/** The player can't change owner. */
export function playerCollarLocked(): boolean {
    return collarLockBinds(modStorage.padlock, isFullOwnerOfPlayer);
}

export function breakRefusal(): string | null {
    if (playerCollarLocked()) return "collar_lock.blocked_break";
    if (playerCheatsBlocked()) return "anti_cheat.padlock_keeps";
    return null;
}

/** As the owner: `member` can't be released. Away subs: the player's own list. */
export function subCollarLocked(member: number): boolean {
    const sub = findCharacter(member);
    const shared = sub ? storageOf(sub)?.padlock : undefined;
    if (shared) return shared.collarLockedTo === Player.MemberNumber && fullyOwnedByPlayer(sub);
    return modStorage.padlock.collarLockedSubs?.includes(member) ?? false;
}

function rememberSub(member: number, locked: boolean): void {
    const subs = new Set(modStorage.padlock.collarLockedSubs ?? []);
    if (locked === subs.has(member)) return;
    if (locked) subs.add(member);
    else subs.delete(member);
    if (subs.size > 0) modStorage.padlock.collarLockedSubs = [...subs];
    else delete modStorage.padlock.collarLockedSubs;
    schedulePersist();
}

/** Wearer side. */
function setPlayerCollarLock(owner: Character | null): void {
    const padlock = modStorage.padlock;
    const by = owner?.MemberNumber ?? padlock.collarLockedTo;
    if (owner) {
        padlock.collarLockedTo = owner.MemberNumber!;
        padlock.collarLockedToName = nickname(owner).slice(0, 50);
    } else {
        delete padlock.collarLockedTo;
        delete padlock.collarLockedToName;
    }
    if (by !== undefined) logPadlockEvent({ kind: owner ? "collar_lock_on" : "collar_lock_off", by });
    saveStorage();
}

function announce(owner: Character, on: boolean): void {
    sendAction(t(on ? "room.collar_lock_on" : "room.collar_lock_off", { wearer: nickname(Player), owner: nickname(owner) }));
}

/** Senders with a proposal on screen. */
const asking = new Set<number>();

function askConsent(from: Character, text: string): Promise<boolean> {
    return new Promise((resolve) => {
        let answered = false;
        const finish = (accepted: boolean) => {
            if (answered) return;
            answered = true;
            clearTimeout(timer);
            resolve(accepted);
        };
        // Still unanswered: this popup is the open one.
        const timer = setTimeout(() => {
            if (!answered) closeModal();
        }, POPUP_MS);
        showModal({
            title: t("collar_lock.title"),
            body: [t(text, { name: `${nickname(from)} (${from.MemberNumber})` })],
            buttons: [
                { text: t("collar_lock.refuse"), variant: "secondary", onClick: () => finish(false) },
                { text: t("collar_lock.accept"), onClick: () => finish(true) }
            ],
            onDismiss: () => finish(false)
        });
    });
}

/** Applied on the receiving side once accepted. */
async function decide(other: Character, on: boolean, asWearer: boolean): Promise<boolean> {
    const member = other.MemberNumber!;
    asking.add(member);
    const accepted = await askConsent(other, `collar_lock.request_${on ? "on" : "off"}_${asWearer ? "wearer" : "owner"}`)
        .finally(() => asking.delete(member));
    if (!accepted) return false;
    if (asWearer) {
        if (!isFullOwnerOfPlayer(member)) return false;
        setPlayerCollarLock(on ? other : null);
        announce(other, on);
    } else {
        if (!fullyOwnedByPlayer(other)) return false;
        rememberSub(member, on);
    }
    return true;
}

/** Answered at once; the decision follows as a packet, so the popup never holds up that player's other messages. */
function registerRequests(): void {
    onRequest<{ on?: unknown }>(REQUEST, null, (data, sender): Answer => {
        const on = data?.on;
        const other = sender.character;
        const member = sender.memberNumber;
        if (typeof on !== "boolean" || !other || asking.has(member)) return REFUSED;
        const asWearer = isFullOwnerOfPlayer(member);
        if (asWearer ? on === playerCollarLocked() : !fullyOwnedByPlayer(other) || on === subCollarLocked(member)) return REFUSED;
        void decide(other, on, asWearer).then((accepted) => sendPacket(ANSWER_PACKET, { on, accepted }, member));
        return { result: "pending" };
    });
}

/** Proposals sent by the player, waiting for the decision. */
const proposals = new Map<number, { on: boolean; deadline: number; resolve: (accepted: boolean) => void }>();

function registerAnswers(): void {
    onPacket<{ on?: unknown; accepted?: unknown }>(ANSWER_PACKET, null, (data, sender) => {
        const member = sender?.MemberNumber;
        const proposal = typeof member === "number" ? proposals.get(member) : undefined;
        if (!proposal || data?.on !== proposal.on) return;
        proposals.delete(member!);
        proposal.resolve(data.accepted === true && Date.now() <= proposal.deadline);
    });
}

function waitForAnswer(member: number, on: boolean): Promise<boolean> {
    proposals.get(member)?.resolve(false);
    return new Promise((resolve) => {
        const deadline = Date.now() + ANSWER_MS;
        proposals.set(member, { on, deadline, resolve });
        setTimeout(() => {
            if (proposals.get(member)?.deadline !== deadline) return;
            proposals.delete(member);
            resolve(false);
        }, ANSWER_MS);
    });
}

/** `target`: the player's full-collar owner, or a sub of the player with the full collar, in the room. */
export async function proposeCollarLock(target: number, on: boolean): Promise<boolean> {
    const other = findCharacter(target);
    if (!other) return false;
    const name = nickname(other);
    const answer = waitForAnswer(target, on);
    const response = await request<{ result?: unknown }>(REQUEST, { target, data: { on }, timeoutMs: 8000 });
    if (!response.ok || response.data?.result !== "pending") {
        proposals.get(target)?.resolve(false);
        proposals.delete(target);
        toasts.error({ message: t(response.ok ? "collar_lock.refused" : "collar_lock.no_answer", { name }), duration: 6000 });
        return false;
    }
    toasts.info({ message: t("collar_lock.pending", { name }), duration: 5000 });
    if (!(await answer)) {
        toasts.error({ message: t("collar_lock.refused", { name }), duration: 6000 });
        return false;
    }
    if (isFullOwnerOfPlayer(target)) {
        setPlayerCollarLock(on ? other : null);
        announce(other, on);
    } else {
        rememberSub(target, on);
    }
    toasts.success({ message: t(on ? "collar_lock.done_on" : "collar_lock.done_off"), duration: 4000 });
    return true;
}

function refuse(text: string): void {
    toasts.error({ message: t(text), duration: 5000 });
}

/** BC still sends a Break when the server already ended the ownership. */
let serverCleared = false;

function registerGuards(): void {
    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as unknown as [string, { MemberNumber?: unknown; Action?: unknown } | undefined];
        if (command === "AccountOwnership") {
            const refusal = data?.Action === "Break" && !serverCleared ? breakRefusal() : null;
            if (refusal) return refuse(refusal);
            if (data?.Action === "Release" && typeof data.MemberNumber === "number" && subCollarLocked(data.MemberNumber)) {
                return refuse("collar_lock.blocked_release");
            }
        }
        return next(args);
    });
    // `push` false: the server already ended it.
    hook("CharacterClearOwnership", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [character, push = true] = args;
        if (!character?.IsPlayer()) return next(args);
        const refusal = push ? breakRefusal() : null;
        if (refusal) return refuse(refusal);
        serverCleared = !push;
        try {
            return next(args);
        } finally {
            serverCleared = false;
        }
    });
    // Changes reputation and the log before clearing.
    hookOptional("ManagementReleaseFromOwner", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const refusal = breakRefusal();
        if (refusal) return refuse(refusal);
        return next(args);
    });
}

/** Lapses once that owner no longer holds the full collar. */
function dropLapsedLock(): void {
    const owner = modStorage.padlock.collarLockedTo;
    if (owner !== undefined && !isFullOwnerOfPlayer(owner)) setPlayerCollarLock(null);
}

export function registerCollarLock(): void {
    registerRequests();
    registerAnswers();
    registerGuards();
    dropLapsedLock();
    hook("ServerAccountOwnership", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        dropLapsedLock();
        return result;
    });
    onRemoteStorage((sender) => {
        const member = sender.MemberNumber;
        if (typeof member !== "number") return;
        rememberSub(member, sender.UltimatePadlock?.padlock.collarLockedTo === Player.MemberNumber && fullyOwnedByPlayer(sender));
    });
}
