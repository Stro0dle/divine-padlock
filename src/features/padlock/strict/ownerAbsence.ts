import { absenceElapsed, markSeen } from "@/core/ownerAbsence";
import { onRequest, request } from "@/sdk/messaging";
import { modStorage, schedulePersist } from "@/storage";
import { hook, HookPriority } from "@/sdk/hooks";
import { trustedNow } from "../clock";

const PRESENCE_REQUEST = "ownerPresence";
const TICK_MS = 60_000;
const CONFIRM_EVERY_MS = 5 * 60_000;
const CONFIRM_VALID_MS = 10 * 60_000;

let confirmedAt = 0;
let askedAt = 0;
let asking = false;

const currentOwner = (): number | undefined => {
    const member = Player.Ownership?.MemberNumber;
    return typeof member === "number" ? member : undefined;
};

const ownerInRoom = (owner: number | undefined) => owner !== undefined && (ChatRoomCharacter ?? []).some((character) => character.MemberNumber === owner);

function ownerHolds(): boolean {
    const padlock = modStorage.padlock;
    const owner = currentOwner();
    const byOwner = (member: number | undefined) => member !== undefined && member === owner;
    return padlock.collarLockedTo !== undefined || (!!padlock.strictPermanent && padlock.strictPermanentBy !== Player.MemberNumber) || (!!padlock.strict && byOwner(padlock.strictBy)) || byOwner(padlock.strictLockedBy);
}

function noteSeen(present: boolean): void {
    const now = trustedNow();
    if (now === null) return;
    if (present) confirmedAt = 0;
    if (markSeen(modStorage.padlock, currentOwner(), now, present)) schedulePersist();
}

export function ownerAbsent(): boolean {
    return absenceElapsed(modStorage.padlock, trustedNow()) && confirmedAt > 0 && Date.now() - confirmedAt < CONFIRM_VALID_MS;
}

async function confirmAbsence(): Promise<void> {
    if (asking || !absenceElapsed(modStorage.padlock, trustedNow()) || !ownerHolds()) return;
    if (Date.now() - askedAt < CONFIRM_EVERY_MS) return;
    askedAt = Date.now();
    const owner = currentOwner();
    if (owner === undefined) {
        confirmedAt = Date.now();
        return;
    }
    asking = true;
    try {
        const answer = await request<{ here?: unknown }>(PRESENCE_REQUEST, { target: owner, transport: "beep", timeoutMs: 10_000 });
        if (answer.ok && answer.data?.here === true) noteSeen(true);
        else confirmedAt = Date.now();
    } finally {
        asking = false;
    }
}

function tick(): void {
    noteSeen(ownerInRoom(currentOwner()));
    void confirmAbsence();
}

const ownsMember = (member: number) => !!Player.SubmissivesList?.has(member) || !!modStorage.padlock.collarLockedSubs?.includes(member);

export function registerOwnerAbsence(): void {
    onRequest(PRESENCE_REQUEST, null, (_data, sender) => (ownsMember(sender.memberNumber) ? { here: true } : undefined));
    hook("ServerAccountBeep", HookPriority.TOP, (args, next) => {
        const from = (args[0] as { MemberNumber?: unknown } | undefined)?.MemberNumber;
        if (typeof from === "number" && from === currentOwner()) noteSeen(true);
        return next(args);
    });
    tick();
    setInterval(tick, TICK_MS);
}
