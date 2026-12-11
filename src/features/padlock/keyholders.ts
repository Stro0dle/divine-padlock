/** Keyholder ledger, kept on the keyholder's client so the wearer cannot erase it. Re-locks always need a click. */
import { PADLOCK_ASSET_NAME } from "@/config";
import { findRemovalEvent, isRemovalKind, sanitizeEventLog, type PadlockEvent } from "@/core/eventLog";
import { observeWearer, sanitizeLook, type LedgerItemLook, type LedgerPadlock } from "@/core/ledger";
import { sanitizePublicConfig } from "@/core/snapshot";
import { BaseLock } from "@/core/roles";
import { t } from "@/i18n";
import { assetDisplayName, findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request, sendLocal } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, onRemoteStorage, schedulePersist } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { eventTime } from "./clock";
import { playerEventLog } from "./eventLog";
import { canPutPadlockOn, getPadlockSettings, holdsKeyTo, memberHoldsKeyTo, playerLockGroups } from "./registry";
import { relationshipBetween, relationshipWithPlayer } from "./relations";
import { sendPadlockUpdate } from "./network";
import { hasPermanentStrictMark } from "./strictMark";
import { isItemGroupName, type PadlockUpdateDto } from "./dto";
import { waitFor } from "@/sdk/async";

type Group = AssetGroupItemName;

const LOG_REQUEST = "padlockLog";
const PING_REQUEST = "padlockPing";

/** How long a joining wearer's mod has to send its snapshot. */
const SNAPSHOT_GRACE = 20_000;
const PING_INTERVAL = 60_000;
/** Consecutive unanswered pings before alerting. */
const PING_MISSES_ALERT = 2;
/** Tolerance between the wearer's and the keyholder's clocks. */
const CLOCK_MARGIN = 2 * 60_000;

/** Keyholders, owner, lovers, and anyone who appears in the log. */
function mayReadLog(reader: Character): boolean {
    if (playerLockGroups().some((group) => holdsKeyTo(group, reader, Player))) return true;
    const relation = relationshipBetween(reader, Player);
    if (relation.isOwner || relation.isLover) return true;
    return playerEventLog().some((event) => event.by === reader.MemberNumber);
}

/** Same readers as `mayReadLog`, for a member who may be in another room. */
export function eventLogFor(member: number): PadlockEvent[] | undefined {
    const relation = relationshipWithPlayer(member);
    const allowed = playerLockGroups().some((group) => memberHoldsKeyTo(group, member)) ||
        relation.isOwner || relation.isLover || playerEventLog().some((event) => event.by === member);
    return allowed ? [...playerEventLog()] : undefined;
}

/** BC has fewer item groups than this. */
const MAX_ASKED_GROUPS = 40;

/** Removals only: lets a former keyholder tell a legitimate removal from tampering once the key is gone. */
function removalEvents(groups: unknown, since: unknown): PadlockEvent[] | undefined {
    if (!Array.isArray(groups) || groups.length === 0 || groups.length > MAX_ASKED_GROUPS || !groups.every(isItemGroupName)) return undefined;
    const from = typeof since === "number" && Number.isFinite(since) ? since : 0;
    const asked = new Set<string>(groups);
    return playerEventLog().filter((event) => event.t >= from && !!event.group && asked.has(event.group) && isRemovalKind(event.kind));
}

function registerWearerRequests(): void {
    onRequest<{ groups?: unknown; since?: unknown }>(LOG_REQUEST, null, (data, sender) => {
        if (!sender.character) return undefined;
        if (mayReadLog(sender.character)) return { log: [...playerEventLog()] };
        // Anyone else in the room only learns how the padlocks they ask about were removed.
        const removals = removalEvents(data?.groups, data?.since);
        return removals ? { log: removals } : undefined;
    });
    onRequest<object>(PING_REQUEST, null, () => ({ enabled: modStorage.padlock.enabled === true, padlocks: playerLockGroups().length }));
}

/** `null` on no answer or refusal. `about` gets those padlocks' removals even without a key. */
export async function fetchEventLog(wearer: Character, about?: { groups: Group[]; since: number }): Promise<PadlockEvent[] | null> {
    if (typeof wearer.MemberNumber !== "number") return null;
    const result = await request<{ log?: unknown }>(LOG_REQUEST, { target: wearer.MemberNumber, data: about ?? {}, timeoutMs: 6000 });
    return result.ok ? sanitizeEventLog(result.data?.log) : null;
}

/** Monotonic ms (`performance.now()`). */
const lastSnapshot = new Map<number, number>();
const joinedAt = new Map<number, number>();
const missedPings = new Map<number, number>();
/** One alert per wearer and reason per session. */
const alerted = new Set<string>();

const ledger = () => (modStorage.ledger ??= {});

function alertOnce(key: string, show: () => void): void {
    if (alerted.has(key)) return;
    alerted.add(key);
    show();
}

/** Divine Padlock if accepted, else the saved base lock, else exclusive; `null` if none allowed. */
function relockLockName(wearer: Character, padlock: LedgerPadlock): string | null {
    if (wearer.UltimatePadlock?.padlock.enabled && canPutPadlockOn(Player, wearer)) return PADLOCK_ASSET_NAME;
    const candidates: string[] = [];
    if (padlock.baseLock === BaseLock.OWNER && DialogCanUseOwnerLockOn(wearer)) candidates.push(BaseLock.OWNER);
    if (padlock.baseLock === BaseLock.LOVERS && DialogCanUseLoverLockOn(wearer)) candidates.push(BaseLock.LOVERS);
    if (padlock.baseLock && padlock.baseLock !== BaseLock.OWNER && padlock.baseLock !== BaseLock.LOVERS) candidates.push(padlock.baseLock);
    candidates.push(BaseLock.EXCLUSIVE);
    return candidates.find((name) => !InventoryIsPermissionBlocked(wearer, name as AssetName, "ItemMisc")) ?? null;
}

/** Dropped from the saved look: the lock is applied afresh. */
const LOCK_PROPERTIES = ["LockedBy", "LockMemberNumber", "LockPickSeed", "CombinationNumber", "Password", "Hint", "LockSet",
    "RemoveTimer", "RemoveItem", "ShowTimer", "EnableRandomInput", "MemberNumberList", "MemberNumberListKeys", "UltimatePadlock"];

function lookOf(item: Item): LedgerItemLook | undefined {
    const property = { ...(ItemPropertiesCompress(item) as Record<string, unknown>) };
    for (const key of LOCK_PROPERTIES) delete property[key];
    if (Array.isArray(property.Effect)) property.Effect = (property.Effect as string[]).filter((effect) => effect !== "Lock");
    return sanitizeLook({ color: item.Color, craft: item.Craft, property });
}

/** Same look, unlocked. `null` if BC refuses. */
function putItemBack(wearer: Character, group: Group, padlock: LedgerPadlock): Item | null {
    if (InventoryIsPermissionBlocked(wearer, padlock.item as AssetName, group)) return null;
    const item = ServerBundledItemToAppearanceItem(wearer.AssetFamily, {
        Name: padlock.item,
        Group: group,
        Color: padlock.look?.color,
        Craft: padlock.look?.craft,
        Property: padlock.look?.property
    } as ItemBundle);
    if (!item || item.Asset.Name !== padlock.item || InventoryBlockedOrLimited(wearer, item)) return null;
    wearer.Appearance.push(item);
    CharacterRefresh(wearer, false);
    return InventoryGet(wearer, group);
}

function settingsUpdate(padlock: LedgerPadlock): PadlockUpdateDto | null {
    const config = padlock.config ? sanitizePublicConfig(padlock.config as Record<string, unknown>) : null;
    if (!config) return null;
    const update: PadlockUpdateDto = {
        minimumRole: config.minimumRole,
        memberNumbers: config.memberNumbers ?? [],
        note: config.note ?? "",
        preventCheatCommands: !!config.preventCheatCommands,
        preventCheatButtons: !!config.preventCheatButtons,
        opaque: !!config.opaque,
        soleKey: !!config.soleKey,
        hideTimer: !!config.hideTimer,
        lockOutfit: !!config.lockOutfit,
        onlineTimer: !!config.onlineTimer,
        removeOnTimer: !!config.removeOnTimer,
        penaltyMinutes: config.penaltyMinutes ?? 0
    };
    if (config.baseLock) update.baseLock = config.baseLock;
    // A timer that already ran out would open the padlock at once.
    if (config.unlockTime && new Date(config.unlockTime).getTime() > eventTime()) update.unlockTime = config.unlockTime;
    return update;
}

/** Waits for the wearer's mod; true once sent. */
async function restoreSettings(wearer: Character, group: Group, padlock: LedgerPadlock): Promise<boolean> {
    const update = settingsUpdate(padlock);
    if (!update) return false;
    if (!(await waitFor(() => !!getPadlockSettings(wearer, group), { timeoutMs: 10_000, intervalMs: 250 }))) return false;
    sendPadlockUpdate(wearer, group, update);
    return true;
}

type RelockResult = "sent" | "not_allowed" | "slot_taken" | "already_locked";

/** Locks locally; the caller sends the appearance. */
function relockItem(wearer: Character, group: Group, padlock: LedgerPadlock, settings: Promise<boolean>[]): RelockResult {
    let item = InventoryGet(wearer, group);
    if (item && item.Asset.Name !== padlock.item) return "slot_taken";
    if (item?.Property?.LockedBy) return "already_locked";
    if (!item) {
        item = putItemBack(wearer, group, padlock);
        if (!item) return "not_allowed";
    }
    const lockName = relockLockName(wearer, padlock);
    if (!lockName) return "not_allowed";
    InventoryLock(wearer, item, lockName as AssetLockType, Player);
    if (!InventoryGet(wearer, group)?.Property?.LockedBy) return "not_allowed";
    if (lockName === PADLOCK_ASSET_NAME && !wearer.UltimatePadlock?.padlock.locks?.[group]) {
        settings.push(restoreSettings(wearer, group, padlock));
    }
    return "sent";
}

function wearerToRelock(memberNumber: number): Character | null {
    const wearer = findCharacter(memberNumber);
    if (!wearer) {
        toasts.warning({ message: t("ledger.relock_not_here") });
        return null;
    }
    if (!Player.CanInteract() || !ServerChatRoomGetAllowItem(Player, wearer)) {
        toasts.error({ message: t("ledger.relock_not_allowed") });
        return null;
    }
    return wearer;
}

function announceSettings(settings: Promise<boolean>[]): void {
    if (settings.length === 0) return;
    void Promise.all(settings).then((sent) => {
        if (sent.some(Boolean)) toasts.info({ message: t("ledger.relock_settings"), duration: 6000 });
    });
}

/** BC's item permissions always apply. */
export function relock(memberNumber: number, group: Group, padlock: LedgerPadlock): void {
    const wearer = wearerToRelock(memberNumber);
    if (!wearer) return;
    const settings: Promise<boolean>[] = [];
    const result = relockItem(wearer, group, padlock, settings);
    if (result === "slot_taken") return void toasts.warning({ message: t("ledger.relock_slot_taken") });
    if (result === "already_locked") return void toasts.info({ message: t("ledger.relock_already_locked") });
    if (result === "not_allowed") return void toasts.error({ message: t("ledger.relock_not_allowed") });
    ChatRoomCharacterItemUpdate(wearer, group);
    // The wearer's client still validates the lock: report a request, not a success.
    toasts.info({ message: t("ledger.relock_sent") });
    announceSettings(settings);
}

/** One update, one toast. */
function relockAll(memberNumber: number, padlocks: { group: Group; padlock: LedgerPadlock }[]): void {
    const wearer = wearerToRelock(memberNumber);
    if (!wearer) return;
    const settings: Promise<boolean>[] = [];
    const sent = padlocks.filter(({ group, padlock }) => relockItem(wearer, group, padlock, settings) === "sent").length;
    if (sent === 0) return void toasts.info({ message: t("ledger.relock_nothing") });
    ChatRoomCharacterUpdate(wearer);
    toasts.info({ message: t("ledger.relock_all_sent", { count: String(sent) }) });
    announceSettings(settings);
}

function actionButton(text: string, primary: boolean, onClick: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = primary ? "up-button up-button--primary up-local__action" : "up-button up-local__action";
    button.textContent = text;
    button.addEventListener("click", onClick);
    return button;
}

function showAlert(text: string, memberNumber: number, padlocks: { group: Group; padlock: LedgerPadlock }[]): HTMLElement {
    const container = document.createElement("div");
    const message = document.createElement("div");
    message.textContent = `⚠ ${text}`;
    container.append(message);
    const itemButtons = padlocks.map(({ group, padlock }) =>
        actionButton(t("ledger.relock", { item: assetDisplayName(group, padlock.item) }), padlocks.length === 1,
            () => relock(memberNumber, group, padlock)));
    if (padlocks.length > 1) {
        const list = document.createElement("div");
        list.hidden = true;
        list.append(...itemButtons);
        const toggle = actionButton(`${t("ledger.relock_items")} ▸`, false, () => {
            list.hidden = !list.hidden;
            toggle.textContent = `${t("ledger.relock_items")} ${list.hidden ? "▸" : "▾"}`;
        });
        container.append(actionButton(t("ledger.relock_all", { count: String(padlocks.length) }), true,
            () => relockAll(memberNumber, padlocks)), toggle, list);
    } else {
        container.append(...itemButtons);
    }
    sendLocal(container);
    toasts.warning({ title: t("common.padlock"), message: text, duration: 8000 });
    return container;
}

/** Removed if the mod answers after all (slow reconnect). */
const modAlerts = new Map<number, HTMLElement>();

function showModAlert(memberNumber: number, text: string, padlocks: { group: Group; padlock: LedgerPadlock }[]): void {
    alertOnce(`${memberNumber}:mod`, () => modAlerts.set(memberNumber, showAlert(text, memberNumber, padlocks)));
}

function withdrawModAlert(memberNumber: number): void {
    const alert = modAlerts.get(memberNumber);
    if (!alert) return;
    modAlerts.delete(memberNumber);
    alert.closest(".up-local")?.remove();
    alerted.delete(`${memberNumber}:mod`);
}

function ledgerPadlocks(memberNumber: number): { group: Group; padlock: LedgerPadlock }[] {
    const entry = ledger()[String(memberNumber)];
    return Object.entries(entry?.padlocks ?? {}).map(([group, padlock]) => ({ group: group as Group, padlock: padlock! }));
}

async function checkMissing(wearer: Character, vanished: { group: Group; padlock: LedgerPadlock }[]): Promise<void> {
    // Like a missing mod, a vanished padlock is only reported to whoever put it on.
    const missing = vanished.filter(({ padlock }) => padlock.placedBy === Player.MemberNumber);
    if (missing.length === 0) return;
    const memberNumber = wearer.MemberNumber!;
    const since = Math.min(...missing.map(({ padlock }) => padlock.seenAt)) - CLOCK_MARGIN;
    const log = await fetchEventLog(wearer, { groups: missing.map(({ group }) => group), since });
    const unexplained = missing.filter(({ group, padlock }) => !log || !findRemovalEvent(log, group, padlock.seenAt - CLOCK_MARGIN));
    if (unexplained.length === 0) return;
    const items = unexplained.map(({ group, padlock }) => assetDisplayName(group, padlock.item)).join(", ");
    const key = `${memberNumber}:missing:${unexplained.map((m) => m.group).join(",")}`;
    const text = log
        ? t("ledger.unexplained", { name: nickname(wearer), items })
        : t("ledger.no_log", { name: nickname(wearer), items });
    alertOnce(key, () => showAlert(text, memberNumber, unexplained));
}

function observe(wearer: Character): void {
    const memberNumber = wearer.MemberNumber;
    const storage = wearer.UltimatePadlock;
    if (typeof memberNumber !== "number" || !storage) return;
    lastSnapshot.set(memberNumber, performance.now());
    missedPings.delete(memberNumber);
    withdrawModAlert(memberNumber);

    const locks = storage.padlock.locks ?? {};
    const present = Object.keys(locks) as Group[];
    const keyed = present
        .filter((group) => holdsKeyTo(group, Player, wearer))
        .map((group) => {
            const settings = getPadlockSettings(wearer, group);
            const worn = InventoryGet(wearer, group);
            return {
                group,
                item: locks[group]!.item.name,
                baseLock: settings?.baseLock,
                look: worn && worn.Asset.Name === locks[group]!.item.name ? lookOf(worn) : undefined,
                config: settings ?? undefined,
                placedBy: locks[group]!.owner
            };
        });

    const known = ledger()[String(memberNumber)];
    if (!known && keyed.length === 0) return;
    const { state, missing } = observeWearer(ledger(), memberNumber, CharacterNickname(wearer), present, keyed, eventTime());
    modStorage.ledger = state;
    schedulePersist();

    if (missing.length > 0) void checkMissing(wearer, missing);
    // A switched-off mod is only reported to whoever put a padlock on: nobody else is told.
    if (!storage.padlock.enabled && keyed.some((p) => p.placedBy === Player.MemberNumber)) {
        alertOnce(`${memberNumber}:disabled`, () => showAlert(t("ledger.disabled", { name: nickname(wearer) }), memberNumber, []));
    }
}

/** Missing, stopped or disabled mods are only reported to whoever put the padlock on. */
function placedPadlocks(memberNumber: number): { group: Group; padlock: LedgerPadlock }[] {
    return ledgerPadlocks(memberNumber).filter(({ padlock }) => padlock.placedBy === Player.MemberNumber);
}

function expectSnapshot(memberNumber: number): void {
    if (memberNumber === Player.MemberNumber || placedPadlocks(memberNumber).length === 0) return;
    const since = performance.now();
    joinedAt.set(memberNumber, since);
    setTimeout(async () => {
        if (!findCharacter(memberNumber) || joinedAt.get(memberNumber) !== since) return;
        if ((lastSnapshot.get(memberNumber) ?? -1) >= since) return;
        // Snapshots are only sent on first contact: confirm with a ping before alerting.
        if ((await request(PING_REQUEST, { target: memberNumber, timeoutMs: 8000 })).ok) return withdrawModAlert(memberNumber);
        const wearer = findCharacter(memberNumber);
        const padlocks = placedPadlocks(memberNumber);
        if (!wearer || padlocks.length === 0) return;
        const text = hasPermanentStrictMark(wearer) ? "ledger.strict_mod_missing" : "ledger.mod_missing";
        showModAlert(memberNumber, t(text, { name: nickname(wearer) }), padlocks);
    }, SNAPSHOT_GRACE);
}

async function pingWearers(): Promise<void> {
    if (!ServerPlayerIsInChatRoom()) return;
    for (const wearer of ChatRoomCharacter ?? []) {
        const memberNumber = wearer.MemberNumber;
        if (typeof memberNumber !== "number" || wearer.IsPlayer() || !wearer.UltimatePadlock) continue;
        if (placedPadlocks(memberNumber).length === 0) continue;
        const result = await request(PING_REQUEST, { target: memberNumber, timeoutMs: 8000 });
        if (result.ok) {
            missedPings.delete(memberNumber);
            withdrawModAlert(memberNumber);
            continue;
        }
        const misses = (missedPings.get(memberNumber) ?? 0) + 1;
        missedPings.set(memberNumber, misses);
        if (misses >= PING_MISSES_ALERT) {
            showModAlert(memberNumber, t("ledger.mod_stopped", { name: nickname(wearer) }), placedPadlocks(memberNumber));
        }
    }
}

let started = false;

export function startKeyholderProtection(): void {
    if (started) return;
    started = true;
    registerWearerRequests();
    onRemoteStorage(observe);

    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        void Promise.resolve(result).then(() => {
            for (const C of ChatRoomCharacter ?? []) if (typeof C.MemberNumber === "number") expectSnapshot(C.MemberNumber);
        }, () => undefined);
        return result;
    });
    hookOptional("ChatRoomSyncMemberJoin", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        const memberNumber = (args[0] as { SourceMemberNumber?: number } | undefined)?.SourceMemberNumber;
        if (typeof memberNumber === "number") expectSnapshot(memberNumber);
        return result;
    });

    setInterval(() => void pingWearers(), PING_INTERVAL);
}
