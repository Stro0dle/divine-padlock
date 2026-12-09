/**
 * Strict mode: the wearer's own switches, and requests from their owner and keyholders.
 * Every request is checked here, on the wearer's side, against `core/strict.ts`.
 */
import {
    canMakeStrictPermanent,
    canUnlockStrict,
    keyholderCanLockStrict,
    ownerCanLockStrict,
    ownerCanSetStrict,
    wearerStrictBlock,
    type StrictBlock,
    type StrictContext,
    type StrictState
} from "@/core/strict";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request, sendAction, sendLocal } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { holdsKeyTo, playerLockGroups } from "./registry";
import { markPermanentStrict } from "./strictMark";

const STRICT_REQUEST = "strictControl";

export type StrictAction = "on" | "off" | "lock" | "unlock";
const STRICT_ACTIONS: readonly StrictAction[] = ["on", "off", "lock", "unlock"];
const isStrictAction = (value: unknown): value is StrictAction => STRICT_ACTIONS.includes(value as StrictAction);

type StrictAnswer = { result: "ok" } | { result: "refused" };

/* ------------------------------- wearer side ------------------------------- */

export function playerStrictState(): StrictState {
    return modStorage.padlock;
}

export function playerStrictContext(): StrictContext {
    return {
        self: Player.MemberNumber,
        now: trustedNow(),
        wearsPadlocks: playerLockGroups().length > 0,
        isOwner: (member) => Player.IsOwnedByMemberNumber(member)
    };
}

/** What keeps the player from turning strict mode off, or `null`. */
export function playerStrictBlock(): StrictBlock | null {
    return wearerStrictBlock(playerStrictState(), playerStrictContext());
}

export function playerCanMakeStrictPermanent(): boolean {
    return canMakeStrictPermanent(playerStrictState());
}

/** Turns strict mode on, for `by` (the player or their owner), and applies it to worn padlocks. */
function turnOn(by: number): boolean {
    const padlock = modStorage.padlock;
    const now = trustedNow();
    // The 7-day minimum runs on server time: without it, strict mode cannot start.
    if (now === null) return false;
    if (!padlock.strict) {
        padlock.strict = true;
        padlock.strictSince = now;
        // The mod cannot be switched off in strict mode.
        padlock.enabled = true;
        for (const config of [...Object.values(padlock.locks ?? {}), ...(padlock.synced ?? [])]) {
            if (!config) continue;
            config.preventCheatButtons = true;
            config.preventCheatCommands = true;
        }
    }
    padlock.strictBy = by;
    logPadlockEvent({ kind: "strict_enabled", by });
    saveStorage();
    return true;
}

function turnOff(by: number): void {
    const padlock = modStorage.padlock;
    delete padlock.strict;
    delete padlock.strictSince;
    delete padlock.strictBy;
    delete padlock.strictLockedBy;
    delete padlock.strictPermanent;
    logPadlockEvent({ kind: "strict_disabled", by });
    saveStorage();
}

/** The player turns strict mode on. Fails only while the server time is unknown. */
export function enablePlayerStrict(): boolean {
    if (modStorage.padlock.strict) return true;
    return turnOn(Player.MemberNumber);
}

/** The player turns strict mode off, if nothing keeps them from it. */
export function disablePlayerStrict(): boolean {
    if (!modStorage.padlock.strict || playerStrictBlock() !== null) return false;
    turnOff(Player.MemberNumber);
    return true;
}

/** The player makes strict mode permanent. Irreversible. */
export function makePlayerStrictPermanent(): boolean {
    if (!playerCanMakeStrictPermanent()) return false;
    const padlock = modStorage.padlock;
    padlock.strictPermanent = true;
    // Nobody holds it any more: it holds itself.
    delete padlock.strictLockedBy;
    delete padlock.allowStrictLock;
    logPadlockEvent({ kind: "strict_permanent", by: Player.MemberNumber });
    saveStorage();
    markPermanentStrict();
    return true;
}

/** Applies a request from `member` (`character` when in the room). Returns whether it was allowed. */
export function applyStrictRequest(action: StrictAction, member: number, character: Character | undefined): boolean {
    const state = playerStrictState();
    const ctx = playerStrictContext();
    if (member === Player.MemberNumber) return false;
    const isOwner = ctx.isOwner(member);

    switch (action) {
        case "on":
            if (!isOwner || !ownerCanSetStrict(state)) return false;
            return turnOn(member);
        case "off":
            if (!isOwner || !ownerCanSetStrict(state)) return false;
            if (state.strict) turnOff(member);
            return true;
        case "lock": {
            // The owner locks it whatever the wearer chose; a keyholder only if the wearer allows it.
            if (isOwner) {
                if (!ownerCanLockStrict(state)) return false;
                modStorage.padlock.strictLockedBy = member;
                logPadlockEvent({ kind: "strict_locked", by: member });
                saveStorage();
                return true;
            }
            if (!keyholderCanLockStrict(state)) return false;
            // A keyholder of a padlock worn right now (checked on the wearer's own data).
            const keyholder = !!character && playerLockGroups().some((group) => holdsKeyTo(group, character, Player));
            if (!keyholder) return false;
            modStorage.padlock.strictLockedBy = member;
            logPadlockEvent({ kind: "strict_locked", by: member });
            saveStorage();
            return true;
        }
        case "unlock":
            if (!canUnlockStrict(state, member, ctx)) return false;
            delete modStorage.padlock.strictLockedBy;
            logPadlockEvent({ kind: "strict_unlocked", by: member });
            saveStorage();
            return true;
    }
}

const ANNOUNCEMENTS: Record<StrictAction, string> = {
    on: "turned on strict mode for",
    off: "turned off strict mode for",
    lock: "locked the strict mode of",
    unlock: "unlocked the strict mode of"
};

function registerWearerRequest(): void {
    onRequest<{ action?: unknown }>(STRICT_REQUEST, null, (data, sender): StrictAnswer => {
        const action = data?.action;
        if (!isStrictAction(action) || !applyStrictRequest(action, sender.memberNumber, sender.character)) return { result: "refused" };
        const who = sender.character ? nickname(sender.character) : sender.name;
        sendAction(`${who} ${ANNOUNCEMENTS[action]} ${nickname(Player)} (Divine Lockpadlock)`);
        return { result: "ok" };
    });
}

/* ------------------------------ requester side ------------------------------ */

/** Asks `target`'s mod to apply `action`; the outcome is shown as a toast. */
export async function sendStrictRequest(target: number, action: StrictAction): Promise<boolean> {
    const inRoom = !!findCharacter(target);
    const response = await request<{ result?: unknown }>(STRICT_REQUEST, {
        target,
        data: { action },
        transport: inRoom ? "packet" : "beep",
        timeoutMs: 8000
    });
    if (!response.ok) {
        toasts.error({ message: t("strict_control.no_answer"), duration: 6000 });
        return false;
    }
    if (response.data?.result !== "ok") {
        toasts.error({ message: t("strict_control.refused"), duration: 6000 });
        return false;
    }
    toasts.success({ message: t(`strict_control.done_${action}`), duration: 4000 });
    return true;
}

const USAGE = "Usage: /strict <member number> on | off | lock | unlock";

export function registerStrictControl(): void {
    registerWearerRequest();
    markPermanentStrict();
    CommandCombine({
        Tag: "strict",
        Description: "<member number> on | off | lock | unlock: Divine Lockpadlock strict mode (owner: on/off/lock/unlock, keyholder: lock/unlock)",
        Action: (_text: string, _message: string, args: string[]) => {
            const target = Number.parseInt(args[0] ?? "", 10);
            const action = (args[1] ?? "").toLowerCase();
            if (!Number.isSafeInteger(target) || target <= 0 || target === Player.MemberNumber || !isStrictAction(action)) {
                sendLocal(USAGE);
                return;
            }
            void sendStrictRequest(target, action);
        }
    });
}
