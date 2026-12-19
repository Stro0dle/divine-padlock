import { collarLockBinds } from "@/core/collarLock";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onPacket, onRequest, request, sendAction, sendPacket } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, onRemoteStorage, saveStorage, schedulePersist, storageOf } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { askConsent, awaitAnswer, pendingAnswers } from "./consent";
import { logPadlockEvent } from "./eventLog";
import { ownerAbsent } from "./ownerAbsence";
import { playerCheatsBlocked } from "./registry";

const REQUEST = "collarLock";
const ANSWER_PACKET = "collarLockAnswer";

type Answer = { result: "pending" | "refused" };
const REFUSED: Answer = { result: "refused" };

const isFullOwnerOfPlayer = (member: number) => Player.IsOwnedByMemberNumber(member) && Player.IsFullyOwned();
const fullyOwnedByPlayer = (sub: Character | undefined): sub is Character => !!sub && sub.IsOwnedByCharacter(Player) && sub.IsFullyOwned();

export function playerCollarLocked(): boolean {
    return collarLockBinds(modStorage.padlock, isFullOwnerOfPlayer) && !ownerAbsent();
}

export function breakRefusal(): string | null {
    if (playerCollarLocked()) return "collar_lock.blocked_break";
    if (playerCheatsBlocked()) return "anti_cheat.padlock_keeps";
    return null;
}

function subCollarLocked(member: number): boolean {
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

const asking = new Set<number>();
const answers = pendingAnswers<number, boolean>();

async function decide(other: Character, on: boolean, asWearer: boolean): Promise<boolean> {
    const member = other.MemberNumber!;
    asking.add(member);
    const text = `collar_lock.request_${on ? "on" : "off"}_${asWearer ? "wearer" : "owner"}`;
    const accepted = await askConsent(t("collar_lock.title"), t(text, { name: `${nickname(other)} (${member})` }))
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

function registerAnswers(): void {
    onPacket<{ on?: unknown; accepted?: unknown }>(ANSWER_PACKET, null, (data, sender) => {
        const member = sender?.MemberNumber;
        if (typeof member === "number") answers.settle(member, data?.on, data?.accepted);
    });
}

export async function proposeCollarLock(target: number, on: boolean): Promise<boolean> {
    const other = findCharacter(target);
    if (!other) return false;
    const name = nickname(other);
    const answer = answers.wait(target, on);
    const response = await request<{ result?: unknown }>(REQUEST, { target, data: { on }, timeoutMs: 8000 });
    if (!response.ok || response.data?.result !== "pending") {
        answers.cancel(target);
        toasts.error({ message: t(response.ok ? "collar_lock.refused" : "collar_lock.no_answer", { name }), duration: 6000 });
        return false;
    }
    if (!(await awaitAnswer(answer, name))) return false;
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

// BC still sends a Break when the server already ended the ownership.
let serverCleared = false;

function registerGuards(): void {
    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, { MemberNumber?: unknown; Action?: unknown } | undefined];
        if (command === "AccountOwnership") {
            const refusal = data?.Action === "Break" && !serverCleared ? breakRefusal() : null;
            if (refusal) return refuse(refusal);
            if (data?.Action === "Release" && typeof data.MemberNumber === "number" && subCollarLocked(data.MemberNumber)) {
                return refuse("collar_lock.blocked_release");
            }
        }
        return next(args);
    });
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
    hookOptional("ManagementReleaseFromOwner", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const refusal = breakRefusal();
        if (refusal) return refuse(refusal);
        return next(args);
    });
}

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
