/**
 * Wire format of mod messages. Pure (no BC globals) so it can be unit-tested.
 *
 * - Packets travel as hidden chat-room messages: `Content` is the mod key and one dictionary
 *   entry carries the packet name and payload. Only room members receive them.
 * - Requests can also travel as secret beeps, which reach players outside the room.
 */

/** Dictionary entry tag marking a mod packet. */
export const PACKET_TAG = "ModPacket";
/** Reserved packet names used by the request / response layer. */
export const REQUEST_PACKET = "__request";
export const RESPONSE_PACKET = "__response";

const MAX_NAME_LENGTH = 64;
const MAX_ID_LENGTH = 64;

export interface Packet {
    name: string
    data?: unknown
}

export interface HiddenChatMessage {
    Type: "Hidden"
    Content: string
    Target?: number
    Dictionary: { Tag: string; Name: string; Data?: unknown }[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isName(value: unknown, max = MAX_NAME_LENGTH): value is string {
    return typeof value === "string" && value.length > 0 && value.length <= max;
}

export function encodePacket(modKey: string, packet: Packet, target?: number): HiddenChatMessage {
    const message: HiddenChatMessage = {
        Type: "Hidden",
        Content: modKey,
        Dictionary: [{ Tag: PACKET_TAG, Name: packet.name, Data: packet.data }]
    };
    if (target !== undefined) message.Target = target;
    return message;
}

/** Extracts our packet from a received chat message, or `null` when it is not one of ours. */
export function decodePacket(modKey: string, message: unknown): Packet | null {
    if (!isRecord(message) || message.Type !== "Hidden" || message.Content !== modKey) return null;
    if (!Array.isArray(message.Dictionary)) return null;
    const entry = message.Dictionary.find((e): e is Record<string, unknown> => isRecord(e) && e.Tag === PACKET_TAG);
    if (!entry || !isName(entry.Name)) return null;
    return { name: entry.Name, data: entry.Data };
}

/* ------------------------------ requests ------------------------------ */

export interface RequestEnvelope {
    id: string
    name: string
    data?: unknown
}

export interface ResponseEnvelope {
    id: string
    data?: unknown
}

export function parseRequestEnvelope(value: unknown): RequestEnvelope | null {
    if (!isRecord(value) || !isName(value.id, MAX_ID_LENGTH) || !isName(value.name)) return null;
    return { id: value.id, name: value.name, data: value.data };
}

export function parseResponseEnvelope(value: unknown): ResponseEnvelope | null {
    if (!isRecord(value) || !isName(value.id, MAX_ID_LENGTH)) return null;
    return { id: value.id, data: value.data };
}

/* -------------------------------- beeps ------------------------------- */

export type BeepBody =
    | { kind: "request"; envelope: RequestEnvelope }
    | { kind: "response"; envelope: ResponseEnvelope };

export function encodeBeep(modKey: string, body: BeepBody): string {
    return JSON.stringify({ mod: modKey, kind: body.kind, ...body.envelope });
}

/** Parses a beep message; `null` when it is not one of ours. Never throws. */
export function decodeBeep(modKey: string, message: unknown): BeepBody | null {
    if (typeof message !== "string" || !message.startsWith("{")) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(message);
    } catch {
        return null;
    }
    if (!isRecord(parsed) || parsed.mod !== modKey) return null;
    if (parsed.kind === "request") {
        const envelope = parseRequestEnvelope(parsed);
        return envelope ? { kind: "request", envelope } : null;
    }
    if (parsed.kind === "response") {
        const envelope = parseResponseEnvelope(parsed);
        return envelope ? { kind: "response", envelope } : null;
    }
    return null;
}

/* --------------------------- pending requests -------------------------- */

export type RequestResult<T> = { ok: true; data: T } | { ok: false; reason: "timeout" | "invalid" };

interface Pending {
    /** Only this member number may answer. */
    from: number
    resolve: (result: RequestResult<unknown>) => void
    timer: ReturnType<typeof setTimeout>
}

/** Correlates responses with outstanding requests, with a timeout per request. */
export class PendingRequests {
    private readonly pending = new Map<string, Pending>();

    public get size(): number {
        return this.pending.size;
    }

    public open(id: string, from: number, timeoutMs: number): Promise<RequestResult<unknown>> {
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                resolve({ ok: false, reason: "timeout" });
            }, timeoutMs);
            this.pending.set(id, { from, resolve, timer });
        });
    }

    /** Delivers a response. Ignored (returns false) for unknown ids or the wrong responder. */
    public settle(id: string, from: number, data: unknown): boolean {
        const entry = this.pending.get(id);
        if (!entry || entry.from !== from) return false;
        clearTimeout(entry.timer);
        this.pending.delete(id);
        entry.resolve({ ok: true, data });
        return true;
    }
}

/**
 * Runs tasks one after another per key (e.g. per sender), so a slow async handler cannot be
 * overtaken by a later message from the same player. Errors are reported, never propagated.
 */
export class KeyedQueue<K> {
    private readonly tails = new Map<K, Promise<void>>();

    constructor(private readonly onError: (error: unknown) => void) {}

    public run(key: K, task: () => unknown): Promise<void> {
        const previous = this.tails.get(key) ?? Promise.resolve();
        const next = previous.then(task).then(
            () => undefined,
            (error) => this.onError(error)
        );
        this.tails.set(key, next);
        void next.then(() => {
            if (this.tails.get(key) === next) this.tails.delete(key);
        });
        return next;
    }
}
