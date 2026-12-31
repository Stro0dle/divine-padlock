import { isRemovalKind, logStart, sanitizeEventLog, type PadlockEvent } from "@/core/eventLog";
import { onRequest, request } from "@/sdk/messaging";
import { modStorage } from "@/storage";
import { playerEventLog } from "../eventLog";
import { usedKeyAround } from "@/core/keyUses";
import { holdsKeyTo, memberHoldsKeyTo, playerLockGroups } from "../registry";
import { relationshipBetween, relationshipWithPlayer } from "../relations";
import { isItemGroupName } from "../dto";

type Group = AssetGroupItemName;

const LOG_REQUEST = "padlockLog";
export const KEY_USE_REQUEST = "padlockKeyUse";
export const PING_REQUEST = "padlockPing";

function mayReadLog(reader: Character): boolean {
    if (playerLockGroups().some((group) => holdsKeyTo(group, reader, Player))) return true;
    const relation = relationshipBetween(reader, Player);
    if (relation.isOwner || relation.isLover) return true;
    return playerEventLog().some((event) => event.by === reader.MemberNumber);
}

export function eventLogFor(member: number): PadlockEvent[] | undefined {
    const relation = relationshipWithPlayer(member);
    const allowed = playerLockGroups().some((group) => memberHoldsKeyTo(group, member)) ||
        relation.isOwner || relation.isLover || playerEventLog().some((event) => event.by === member);
    return allowed ? [...playerEventLog()] : undefined;
}

const MAX_ASKED_GROUPS = 40;

function removalEvents(groups: unknown, since: unknown): PadlockEvent[] | undefined {
    if (!Array.isArray(groups) || groups.length === 0 || groups.length > MAX_ASKED_GROUPS || !groups.every(isItemGroupName)) return undefined;
    const from = typeof since === "number" && Number.isFinite(since) ? since : 0;
    const asked = new Set<string>(groups);
    return playerEventLog().filter((event) => event.t >= from && !!event.group && asked.has(event.group) && isRemovalKind(event.kind));
}

export function registerWearerRequests(): void {
    onRequest<{ groups?: unknown; since?: unknown }>(LOG_REQUEST, null, (data, sender) => {
        if (!sender.character) return undefined;
        const log = mayReadLog(sender.character) ? [...playerEventLog()] : removalEvents(data?.groups, data?.since);
        return { log, start: logStart(playerEventLog()) };
    });
    onRequest<{ wearer?: unknown; group?: unknown; t?: unknown }>(KEY_USE_REQUEST, null, (data) => {
        if (typeof data?.wearer !== "number" || !isItemGroupName(data.group) || typeof data.t !== "number") return undefined;
        return { used: usedKeyAround(modStorage.keyUses, data.wearer, data.group, data.t) };
    });
    onRequest<object>(PING_REQUEST, null, () => ({ enabled: modStorage.padlock.enabled === true, padlocks: playerLockGroups().length }));
}

interface LogAnswer {
    log: PadlockEvent[] | null
    start: number
}

export async function fetchLogAnswer(wearer: Character, about?: { groups: Group[]; since: number }): Promise<LogAnswer | null> {
    if (typeof wearer.MemberNumber !== "number") return null;
    const result = await request<{ log?: unknown; start?: unknown }>(LOG_REQUEST, { target: wearer.MemberNumber, data: about ?? {}, timeoutMs: 6000 });
    if (!result.ok) return null;
    const log = result.data?.log;
    const start = result.data?.start;
    return { log: Array.isArray(log) ? sanitizeEventLog(log) : null, start: typeof start === "number" ? start : 0 };
}

export const fetchEventLog = async (wearer: Character): Promise<PadlockEvent[] | null> => (await fetchLogAnswer(wearer))?.log ?? null;
