import { TIMING } from "@/config";
import { ERASE_WINDOW_MS } from "@/core/eraseDelay";
import { CLOCK_MARGIN, erasedSince, findPossibleRemoval, type PadlockEvent } from "@/core/eventLog";
import { dropLost, markLost, observeWearer, type LedgerPadlock, type LedgerStrict, type LedgerUpdate } from "@/core/ledger";
import type { ModStorage } from "@/core/types";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { request, sendLocal } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, onRemoteStorage, schedulePersist } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/sdk/hooks";
import { formatDateTime } from "@/ui/components/labels";
import { eventTime } from "../clock";
import { getPadlockSettings, holdsKeyTo } from "../registry";
import { noteOpened } from "./receipts";
import { hasPermanentStrictMark } from "../strict/strictMark";
import { fetchLogAnswer, KEY_USE_REQUEST, PING_REQUEST, registerWearerRequests } from "./wearerRequests";
import { autoRelock, lookOf } from "./relock";

type Group = AssetGroupItemName;

const SNAPSHOT_GRACE = 60_000;
const CHECK_INTERVAL = 60_000;
const PING_TIMEOUT = 15_000;
const STRIPPED_GRACE = TIMING.cooldownDuration + 30_000;

const lastSnapshot = new Map<number, number>();
const joinedAt = new Map<number, number>();
const alerted = new Set<string>();
const strictAlerts = new Map<number, HTMLElement>();

const ledger = () => (modStorage.ledger ??= {});

function alertOnce(key: string, text: string): HTMLElement | undefined {
    if (alerted.has(key)) return undefined;
    alerted.add(key);
    const message = document.createElement("div");
    message.textContent = `⚠ ${text}`;
    sendLocal(message);
    toasts.warning({ title: t("common.padlock"), message: text, duration: 8000 });
    return message;
}

function strictModAlert(wearer: Character, padlocks: number): void {
    const memberNumber = wearer.MemberNumber!;
    const strict = ledger()[String(memberNumber)]?.strict;
    const marked = hasPermanentStrictMark(wearer);
    let text: string | null = null;
    if (padlocks > 0) text = marked ? t("ledger.strict_mod_missing", { name: nickname(wearer) }) : null;
    else if (strict?.permanent && !marked) text = t("ledger.strict_removed", { name: nickname(wearer) });
    else if (strict) text = t("ledger.strict_mod_off", { name: nickname(wearer) });
    if (!text) return;
    const shown = alertOnce(`${memberNumber}:mod`, text);
    if (shown) strictAlerts.set(memberNumber, shown);
}

function addonAnswers(memberNumber: number): void {
    const alert = strictAlerts.get(memberNumber);
    if (!alert) return;
    strictAlerts.delete(memberNumber);
    alert.closest(".up-local")?.remove();
    alerted.delete(`${memberNumber}:mod`);
}

function placedPadlocks(memberNumber: number): { group: Group; padlock: LedgerPadlock }[] {
    const entry = ledger()[String(memberNumber)];
    return Object.entries(entry?.padlocks ?? {}).map(([group, padlock]) => ({ group: group as Group, padlock: padlock! }));
}

type Receipts = Pick<LedgerUpdate, "touched" | "opened">;

async function checkMissing(wearer: Character, missing: { group: Group; padlock: LedgerPadlock }[], receipts: Receipts): Promise<void> {
    if (missing.length === 0) return;
    const memberNumber = wearer.MemberNumber!;
    const since = Math.min(...missing.map(({ padlock }) => padlock.seenAt)) - CLOCK_MARGIN;
    const answer = await fetchLogAnswer(wearer, { groups: missing.map(({ group }) => group), since });
    if (!answer?.log) return storeLost(wearer, missing);
    const { log, start } = answer;
    const owner = wearer.Ownership?.MemberNumber;
    const removals = missing.map(({ group, padlock }) => findPossibleRemoval(log, group, padlock.seenAt - CLOCK_MARGIN, {
        me: Player.MemberNumber!,
        owner: typeof owner === "number" ? owner : undefined,
        assetExists: !!AssetGet(wearer.AssetFamily, group, padlock.item as AssetName),
        config: padlock.config,
        placedBy: padlock.placedBy,
        touched: receipts.touched,
        opened: receipts.opened[group]
    }));
    const confirmed = await Promise.all(missing.map(({ group, padlock }, i) => erasedSince(start, padlock.seenAt) || (removals[i] ? confirmRemoval(memberNumber, group, removals[i]) : false)));
    const lost = missing.filter((_, i) => !confirmed[i]);
    modStorage.ledger = dropLost(ledger(), memberNumber, missing.filter((_, i) => confirmed[i]).map(({ group }) => group));
    storeLost(wearer, lost);
    autoRelock(memberNumber, lost);
}

function storeLost(wearer: Character, lost: { group: Group; padlock: LedgerPadlock }[]): void {
    modStorage.ledger = markLost(ledger(), wearer.MemberNumber!, CharacterNickname(wearer), lost, eventTime());
    schedulePersist();
}

async function confirmRemoval(wearer: number, group: Group, event: PadlockEvent): Promise<boolean> {
    const by = event.by;
    if (event.kind !== "unlocked_key" || by === undefined || by === Player.MemberNumber || by === wearer) return true;
    const result = await request<{ used?: unknown }>(KEY_USE_REQUEST, {
        target: by,
        transport: findCharacter(by) ? "packet" : "beep",
        data: { wearer, group, t: event.t },
        timeoutMs: PING_TIMEOUT
    });
    return !result.ok || result.data?.used !== false;
}

function strictWatch(wearer: Character, storage: ModStorage): LedgerStrict | undefined {
    const strict: LedgerStrict = {};
    if (wearer.IsOwnedByCharacter(Player) && (storage.padlock.strictPermanent === true || hasPermanentStrictMark(wearer))) strict.permanent = true;
    if (storage.padlock.strictLockedBy === Player.MemberNumber) strict.lockedBy = Player.MemberNumber;
    return Object.keys(strict).length > 0 ? strict : undefined;
}

const STRICT_LIFTS: readonly string[] = ["strict_disabled", "strict_unpermanent", "strict_unlocked"];

async function checkStrict(wearer: Character, before: LedgerStrict | undefined, after: LedgerStrict | undefined, seenAt: number, touched: readonly number[]): Promise<void> {
    const me = Player.MemberNumber;
    const permanent = wearer.UltimatePadlock?.padlock.strictPermanent === true || hasPermanentStrictMark(wearer);
    const lostPermanent = !!before?.permanent && !permanent && wearer.IsOwnedByCharacter(Player);
    const lostLock = before?.lockedBy === me && after?.lockedBy !== me && !permanent;
    if ((!lostPermanent && !lostLock) || touched.some((t) => t >= seenAt - CLOCK_MARGIN)) return;
    const owner = wearer.Ownership?.MemberNumber;
    const answer = await fetchLogAnswer(wearer);
    if (answer && erasedSince(answer.start, seenAt)) return;
    const liftedByOwner = answer?.log?.some((event) => event.t >= seenAt - CLOCK_MARGIN && event.by === owner && STRICT_LIFTS.includes(event.kind));
    if (!lostPermanent && typeof owner === "number" && owner !== me && liftedByOwner) return;
    alertOnce(`${wearer.MemberNumber}:strict`, t("ledger.strict_removed", { name: nickname(wearer) }));
}

function eraseAlert(wearer: Character, placedByMe: boolean): void {
    const eraseAt = wearer.UltimatePadlock?.padlock.eraseAt;
    if (eraseAt === undefined || eventTime() >= eraseAt + ERASE_WINDOW_MS) return;
    if (!placedByMe && !wearer.IsOwnedByCharacter(Player)) return;
    alertOnce(`${wearer.MemberNumber}:erase:${eraseAt}`, t("ledger.erase_asked", { name: nickname(wearer), date: formatDateTime(eraseAt) }));
}

function observe(wearer: Character): void {
    const memberNumber = wearer.MemberNumber;
    const storage = wearer.UltimatePadlock;
    if (typeof memberNumber !== "number" || !storage) return;
    lastSnapshot.set(memberNumber, performance.now());
    addonAnswers(memberNumber);

    const locks = storage.padlock.locks ?? {};
    const present = Object.keys(locks) as Group[];
    const keyed = present
        .filter((group) => locks[group]!.owner === Player.MemberNumber && holdsKeyTo(group, Player, wearer))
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

    eraseAlert(wearer, keyed.length > 0);
    const known = ledger()[String(memberNumber)];
    const strict = strictWatch(wearer, storage);
    if (!known && keyed.length === 0 && !strict) return;
    const { state, missing, touched, opened } = observeWearer(ledger(), memberNumber, CharacterNickname(wearer), present, keyed, eventTime(), { strict, me: Player.MemberNumber });
    modStorage.ledger = state;
    schedulePersist();

    if (missing.length > 0) void checkMissing(wearer, missing, { touched, opened });
    if (known) void checkStrict(wearer, known.strict, strict, known.seenAt, touched);
    if (!storage.padlock.enabled && keyed.length > 0) {
        alertOnce(`${memberNumber}:disabled`, t("ledger.disabled", { name: nickname(wearer) }));
    }
}

function lostPadlocks(memberNumber: number): { group: Group; padlock: LedgerPadlock }[] {
    const lost = ledger()[String(memberNumber)]?.lost ?? {};
    return Object.entries(lost).map(([group, padlock]) => ({ group: group as Group, padlock: padlock! }));
}

const watched = (memberNumber: number): boolean =>
    placedPadlocks(memberNumber).length > 0 || lostPadlocks(memberNumber).length > 0 || !!ledger()[String(memberNumber)]?.strict;

const strippedSince = new Map<string, number>();
const strippedReported = new Set<string>();

function checkWorn(wearer: Character): void {
    const memberNumber = wearer.MemberNumber!;
    const gone = placedPadlocks(memberNumber).filter(({ group, padlock }) => {
        const key = `${memberNumber}:${group}`;
        const item = InventoryGet(wearer, group);
        if (item?.Asset.Name === padlock.item && item.Property?.LockedBy) {
            strippedSince.delete(key);
            strippedReported.delete(key);
            return false;
        }
        const since = strippedSince.get(key);
        if (since === undefined) strippedSince.set(key, performance.now());
        if (since === undefined || performance.now() - since < STRIPPED_GRACE || strippedReported.has(key)) return false;
        strippedReported.add(key);
        return true;
    });
    const entry = ledger()[String(memberNumber)];
    void checkMissing(wearer, [...lostPadlocks(memberNumber), ...gone], { touched: entry?.touched ?? [], opened: entry?.opened ?? {} });
}

function expectSnapshot(memberNumber: number): void {
    if (memberNumber === Player.MemberNumber || !watched(memberNumber)) return;
    const since = performance.now();
    joinedAt.set(memberNumber, since);
    setTimeout(async () => {
        if (!findCharacter(memberNumber) || joinedAt.get(memberNumber) !== since) return;
        if ((lastSnapshot.get(memberNumber) ?? -1) >= since) return;
        if ((await request(PING_REQUEST, { target: memberNumber, timeoutMs: PING_TIMEOUT })).ok) return addonAnswers(memberNumber);
        const wearer = findCharacter(memberNumber);
        if (wearer && !wearer.UltimatePadlock && watched(memberNumber)) strictModAlert(wearer, placedPadlocks(memberNumber).length);
    }, SNAPSHOT_GRACE);
}

function checkRoom(): void {
    if (!ServerPlayerIsInChatRoom()) return;
    const here = new Set((ChatRoomCharacter ?? []).map((c) => `${c.MemberNumber}:`));
    for (const key of strippedSince.keys()) {
        if (here.has(key.slice(0, key.indexOf(":") + 1))) continue;
        strippedSince.delete(key);
        strippedReported.delete(key);
    }
    for (const wearer of ChatRoomCharacter ?? []) {
        const memberNumber = wearer.MemberNumber;
        if (typeof memberNumber !== "number" || wearer.IsPlayer() || !wearer.UltimatePadlock || !watched(memberNumber)) continue;
        checkWorn(wearer);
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

    hook("ServerSend", HookPriority.OBSERVE, (args, next) => {
        const [command, data] = args as [string, Record<string, unknown> | undefined];
        if (command === "ChatRoomCharacterItemUpdate" && typeof data?.Target === "number") noteOpened(findCharacter(data.Target), [data], String(data.Group));
        else if (command === "ChatRoomCharacterUpdate" && typeof data?.ID === "string" && Array.isArray(data.Appearance)) {
            noteOpened(ChatRoomCharacter?.find((c) => c.CharacterID === data.ID), data.Appearance);
        }
        return next(args);
    });

    setInterval(checkRoom, CHECK_INTERVAL);
}
