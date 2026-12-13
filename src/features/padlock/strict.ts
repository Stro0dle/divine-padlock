/** Every strict request is checked on the wearer's side against `core/strict.ts`. */
import { canMakeStrictPermanent, canUnlockStrict, keyholderCanLockStrict, keyholderCanTurnOnStrict, ownerCanLockStrict, ownerCanSetPermanent, ownerCanSetStrict, wearerStrictBlock, type StrictBlock, type StrictContext, type StrictState } from "@/core/strict";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onPacket, onRequest, request, sendAction, sendLocal, sendPacket } from "@/sdk/messaging";
import { closeModal, showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage, storageOf } from "@/storage";
import { trustedNow } from "./clock";
import { logPadlockEvent } from "./eventLog";
import { noteOwnAction } from "./receipts";
import { holdsKeyTo, memberHoldsKeyTo, playerLockGroups } from "./registry";
import { markPermanentStrict, unmarkPermanentStrict } from "./strictMark";

const STRICT_REQUEST = "strictControl";
const ANSWER_PACKET = "strictAnswer";
/** The popup closes earlier, so a late accept never lands after the requester gave up. */
const ANSWER_MS = 90_000;
const POPUP_MS = ANSWER_MS - 10_000;

export type StrictAction = "on" | "off" | "lock" | "unlock" | "permanent" | "unpermanent";
const STRICT_ACTIONS: readonly StrictAction[] = ["on", "off", "lock", "unlock", "permanent", "unpermanent"];
const isStrictAction = (value: unknown): value is StrictAction => STRICT_ACTIONS.includes(value as StrictAction);

type StrictAnswer = { result: "ok" | "pending" | "refused" };

/** A key to a padlock worn right now, a role key included (checked on the wearer's own data). */
const holdsWornKey = (member: number) => playerLockGroups().some((group) => memberHoldsKeyTo(group, member));

export function playerStrictState(): StrictState {
    return modStorage.padlock;
}

export function playerStrictContext(): StrictContext {
    return {
        self: Player.MemberNumber,
        now: trustedNow(),
        wearsPadlocks: playerLockGroups().length > 0,
        isOwner: (member) => Player.IsOwnedByMemberNumber(member),
        isFullOwner: (member) => Player.IsOwnedByMemberNumber(member) && Player.IsFullyOwned()
    };
}

/** What keeps the player from turning strict mode off, or `null`. */
export function playerStrictBlock(): StrictBlock | null {
    return wearerStrictBlock(playerStrictState(), playerStrictContext());
}

export function playerCanMakeStrictPermanent(): boolean {
    return canMakeStrictPermanent(playerStrictState());
}

/** `by`: the player or their owner. Also applies to worn padlocks. */
function turnOn(by: number, name: string): boolean {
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
    padlock.strictByName = name;
    logPadlockEvent({ kind: "strict_enabled", by });
    saveStorage();
    return true;
}

function turnOff(by: number): void {
    const padlock = modStorage.padlock;
    delete padlock.strict;
    delete padlock.strictSince;
    delete padlock.strictBy;
    delete padlock.strictByName;
    delete padlock.strictLockedBy;
    delete padlock.strictLockedByName;
    delete padlock.strictPermanent;
    logPadlockEvent({ kind: "strict_disabled", by });
    saveStorage();
}

/** Fails only while the server time is unknown. */
export function enablePlayerStrict(): boolean {
    if (modStorage.padlock.strict) return true;
    return turnOn(Player.MemberNumber, CharacterNickname(Player));
}

export function disablePlayerStrict(): boolean {
    if (!modStorage.padlock.strict || playerStrictBlock() !== null) return false;
    turnOff(Player.MemberNumber);
    return true;
}

/** Only a full-collar owner can lift it. */
export function makePlayerStrictPermanent(): boolean {
    if (!playerCanMakeStrictPermanent()) return false;
    makePermanent(Player.MemberNumber);
    return true;
}

function makePermanent(by: number): void {
    const padlock = modStorage.padlock;
    padlock.strictPermanent = true;
    // Nobody holds it any more: it holds itself.
    delete padlock.strictLockedBy;
    delete padlock.strictLockedByName;
    delete padlock.allowStrictLock;
    logPadlockEvent({ kind: "strict_permanent", by });
    saveStorage();
    markPermanentStrict();
}

/** Strict mode stays on. */
function liftPermanent(by: number): void {
    delete modStorage.padlock.strictPermanent;
    logPadlockEvent({ kind: "strict_unpermanent", by });
    saveStorage();
    unmarkPermanentStrict();
}

/** A keyholder's request the wearer must accept first. */
function needsConsent(action: StrictAction, member: number): boolean {
    const state = playerStrictState();
    if (playerStrictContext().isOwner(member) || !holdsWornKey(member)) return false;
    return (action === "on" && keyholderCanTurnOnStrict(state)) || (action === "lock" && keyholderCanLockStrict(state));
}

/** `consented`: a keyholder's request the wearer accepted. Returns whether it was allowed. */
export function applyStrictRequest(action: StrictAction, member: number, name: string, consented = false): boolean {
    const state = playerStrictState();
    const ctx = playerStrictContext();
    if (member === Player.MemberNumber) return false;
    const isOwner = ctx.isOwner(member);

    switch (action) {
        case "on":
            if (isOwner) return ownerCanSetStrict(state) && turnOn(member, name);
            return consented && needsConsent(action, member) && turnOn(member, name);
        case "off":
            if (!isOwner || !ownerCanSetStrict(state)) return false;
            if (state.strict) turnOff(member);
            return true;
        case "lock": {
            // The owner locks it whatever the wearer chose; a keyholder only if she allows it and accepts.
            if (isOwner) {
                if (!ownerCanLockStrict(state)) return false;
                modStorage.padlock.strictLockedBy = member;
                modStorage.padlock.strictLockedByName = name;
                logPadlockEvent({ kind: "strict_locked", by: member });
                saveStorage();
                return true;
            }
            if (!consented || !needsConsent(action, member)) return false;
            modStorage.padlock.strictLockedBy = member;
            modStorage.padlock.strictLockedByName = name;
            logPadlockEvent({ kind: "strict_locked", by: member });
            saveStorage();
            return true;
        }
        case "permanent":
            if (!ownerCanSetPermanent(state, true, member, ctx)) return false;
            makePermanent(member);
            return true;
        case "unpermanent":
            if (!ownerCanSetPermanent(state, false, member, ctx)) return false;
            liftPermanent(member);
            return true;
        case "unlock":
            if (!canUnlockStrict(state, member, ctx)) return false;
            delete modStorage.padlock.strictLockedBy;
            delete modStorage.padlock.strictLockedByName;
            logPadlockEvent({ kind: "strict_unlocked", by: member });
            saveStorage();
            return true;
    }
}

/** Senders with a request on screen. */
const asking = new Set<number>();

function askConsent(who: string, action: "on" | "lock"): Promise<boolean> {
    return new Promise((resolve) => {
        let answered = false;
        const finish = (accepted: boolean) => {
            if (answered) return;
            answered = true;
            clearTimeout(timer);
            resolve(accepted);
        };
        const timer = setTimeout(() => {
            if (!answered) closeModal();
        }, POPUP_MS);
        showModal({
            title: t("settings.padlock.strict_title"),
            body: [t(`strict_control.request_${action}`, { name: who })],
            buttons: [
                { text: t("collar_lock.refuse"), variant: "secondary", onClick: () => finish(false) },
                { text: t("collar_lock.accept"), onClick: () => finish(true) }
            ],
            onDismiss: () => finish(false)
        });
    });
}

function registerWearerRequest(): void {
    onRequest<{ action?: unknown }>(STRICT_REQUEST, null, (data, sender): StrictAnswer => {
        const action = data?.action;
        const member = sender.memberNumber;
        if (!isStrictAction(action)) return { result: "refused" };
        const who = sender.character ? nickname(sender.character) : sender.name;
        const announce = () => sendAction(t(`room.strict_${action}`, { name: who, wearer: nickname(Player) }));
        if (applyStrictRequest(action, member, sender.name)) {
            announce();
            return { result: "ok" };
        }
        if ((action !== "on" && action !== "lock") || !needsConsent(action, member) || asking.has(member)) return { result: "refused" };
        asking.add(member);
        void askConsent(`${who} (${member})`, action).finally(() => asking.delete(member)).then((accepted) => {
            const done = accepted && applyStrictRequest(action, member, sender.name, true);
            if (done) announce();
            sendPacket(ANSWER_PACKET, { action, accepted: done }, member);
        });
        return { result: "pending" };
    });
}

/** Requests sent by the player, waiting for the wearer. */
const waiting = new Map<number, { action: StrictAction; deadline: number; resolve: (accepted: boolean) => void }>();

function waitForAnswer(member: number, action: StrictAction): Promise<boolean> {
    waiting.get(member)?.resolve(false);
    return new Promise((resolve) => {
        const deadline = Date.now() + ANSWER_MS;
        waiting.set(member, { action, deadline, resolve });
        setTimeout(() => {
            if (waiting.get(member)?.deadline !== deadline) return;
            waiting.delete(member);
            resolve(false);
        }, ANSWER_MS);
    });
}

function registerAnswers(): void {
    onPacket<{ action?: unknown; accepted?: unknown }>(ANSWER_PACKET, null, (data, sender) => {
        const member = sender?.MemberNumber;
        const entry = typeof member === "number" ? waiting.get(member) : undefined;
        if (!entry || data?.action !== entry.action) return;
        waiting.delete(member!);
        entry.resolve(data.accepted === true && Date.now() <= entry.deadline);
    });
}

export type StrictOptionLabel = "strict_turn_on" | "strict_turn_off" | "strict_unlock" | "strict_owner_lock" | "strict_lock"
    | "strict_make_permanent" | "strict_lift_permanent";

/** What the player may ask of `target`; `groups`: the padlocks a keyholder key counts for. */
export function strictOptions(target: Character, groups: readonly AssetGroupItemName[]): [StrictOptionLabel, StrictAction][] {
    const state = storageOf(target)?.padlock;
    if (!state || target.IsPlayer()) return [];
    const isOwner = target.IsOwnedByCharacter(Player);
    const options: [StrictOptionLabel, StrictAction][] = [];
    const keyholder = groups.some((group) => holdsKeyTo(group, Player, target));
    if (isOwner && ownerCanSetStrict(state)) options.push(state.strict ? ["strict_turn_off", "off"] : ["strict_turn_on", "on"]);
    else if (keyholder && keyholderCanTurnOnStrict(state)) options.push(["strict_turn_on", "on"]);
    if (isOwner && target.IsFullyOwned() && state.strict) {
        options.push(state.strictPermanent ? ["strict_lift_permanent", "unpermanent"] : ["strict_make_permanent", "permanent"]);
    }
    if (state.strictLockedBy !== undefined && !state.strictPermanent && (state.strictLockedBy === Player.MemberNumber || isOwner)) {
        options.push(["strict_unlock", "unlock"]);
    } else if (isOwner && ownerCanLockStrict(state) && state.strictBy !== Player.MemberNumber) {
        // Turned on by the wearer: the owner can still keep them from turning it off.
        options.push(["strict_owner_lock", "lock"]);
    } else if (keyholder && keyholderCanLockStrict(state)) {
        options.push(["strict_lock", "lock"]);
    }
    return options;
}

export async function sendStrictRequest(target: number, action: StrictAction): Promise<boolean> {
    const other = findCharacter(target);
    const answer = waitForAnswer(target, action);
    noteOwnAction(target);
    const response = await request<{ result?: unknown }>(STRICT_REQUEST, {
        target,
        data: { action },
        transport: other ? "packet" : "beep",
        timeoutMs: 8000
    });
    const result = response.ok ? response.data?.result : undefined;
    if (result !== "pending") {
        waiting.get(target)?.resolve(false);
        waiting.delete(target);
    }
    if (!response.ok) {
        toasts.error({ message: t("strict_control.no_answer"), duration: 6000 });
        return false;
    }
    if (result === "pending") {
        const name = other ? nickname(other) : `#${target}`;
        toasts.info({ message: t("collar_lock.pending", { name }), duration: 5000 });
        if (!(await answer)) {
            toasts.error({ message: t("collar_lock.refused", { name }), duration: 6000 });
            return false;
        }
    } else if (result !== "ok") {
        toasts.error({ message: t("strict_control.refused"), duration: 6000 });
        return false;
    }
    toasts.success({ message: t(`strict_control.done_${action}`), duration: 4000 });
    return true;
}

export function registerStrictControl(): void {
    registerWearerRequest();
    registerAnswers();
    markPermanentStrict();
    CommandCombine({
        Tag: "strict",
        get Description() {
            return t("strict_control.command_description");
        },
        Action: (_text: string, _message: string, args: string[]) => {
            const target = Number.parseInt(args[0] ?? "", 10);
            const action = (args[1] ?? "").toLowerCase();
            if (!Number.isSafeInteger(target) || target <= 0 || target === Player.MemberNumber || !isStrictAction(action)) {
                sendLocal(t("strict_control.usage"));
                return;
            }
            void sendStrictRequest(target, action);
        }
    });
}
