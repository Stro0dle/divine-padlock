/**
 * Chat-room packets, requests (room packets or secret beeps), action messages and local notes.
 *
 * Incoming packets are caught by a BC "pre" message handler, so they never reach the chat log,
 * and are processed one at a time per sender. Handlers may be async; they are awaited.
 */
import { hook, HookPriority, modInfo } from "./mod";
import { randomId } from "./async";
import { logger } from "./log";
import {
    decodeBeep,
    decodePacket,
    encodeBeep,
    encodePacket,
    KeyedQueue,
    parseRequestEnvelope,
    parseResponseEnvelope,
    PendingRequests,
    REQUEST_PACKET,
    RESPONSE_PACKET,
    type RequestEnvelope,
    type RequestResult
} from "./protocol";
import { validatePayload, type Schema } from "./validation";

export type { RequestResult } from "./protocol";

export interface RequestSender {
    memberNumber: number
    /** Display name as known to the transport (room nickname, or the beep's account name). */
    name: string
    /** Set when the sender is in the current room. */
    character?: Character
}

type PacketHandler<T> = (data: T, sender: Character) => unknown;
type RequestHandler<T> = (data: T, sender: RequestSender) => unknown;

interface Registration<H> {
    schema: Schema<object> | null
    handler: H
}

/** `ServerSend` with its event map resolved (bc-stubs types it through socket.io's helpers). */
const serverSend = ServerSend as unknown as <E extends keyof ClientToServerEvents>(
    event: E, ...args: Parameters<ClientToServerEvents[E]>
) => void;

const DEFAULT_REQUEST_TIMEOUT = 6000;
/** Message handler priority: negative = before BC processes the message. */
const MESSAGE_HANDLER_PRIORITY = -500;

const packetHandlers = new Map<string, Registration<PacketHandler<any>>[]>();
const requestHandlers = new Map<string, Registration<RequestHandler<any>>>();
const pending = new PendingRequests();
const queue = new KeyedQueue<number>((error) => logger.error("Message handler failed:", error));
let started = false;

function remover<T>(list: T[], entry: T): () => void {
    return () => {
        const index = list.indexOf(entry);
        if (index !== -1) list.splice(index, 1);
    };
}

async function parse<T extends object>(schema: Schema<T> | null, data: unknown, label: string): Promise<T | null> {
    if (!schema) return (data ?? {}) as T;
    return validatePayload(schema, data, label);
}

/* -------------------------------- packets ------------------------------- */

/** Listens to a packet. With a schema, invalid payloads are dropped before `handler` runs. */
export function onPacket<T extends object>(name: string, schema: Schema<T> | null, handler: PacketHandler<T>): () => void {
    const list = packetHandlers.get(name) ?? [];
    packetHandlers.set(name, list);
    const entry: Registration<PacketHandler<any>> = { schema, handler };
    list.push(entry);
    return remover(list, entry);
}

/** Sends a hidden packet to the room, or to one member of it. */
export function sendPacket<T = unknown>(name: string, data?: T, target?: number): void {
    if (!ServerPlayerIsInChatRoom()) return;
    serverSend("ChatRoomChat", encodePacket(modInfo().key, { name, data }, target) as unknown as ServerChatRoomMessage);
}

async function dispatchPacket(name: string, data: unknown, sender: Character): Promise<void> {
    if (name === REQUEST_PACKET) {
        const envelope = parseRequestEnvelope(data);
        if (envelope) await answerRequest(envelope, { memberNumber: sender.MemberNumber!, name: CharacterNickname(sender), character: sender }, "packet");
        return;
    }
    if (name === RESPONSE_PACKET) {
        const envelope = parseResponseEnvelope(data);
        if (envelope) pending.settle(envelope.id, sender.MemberNumber!, envelope.data);
        return;
    }
    for (const { schema, handler } of [...(packetHandlers.get(name) ?? [])]) {
        const payload = await parse(schema, data, name);
        if (payload !== null) await handler(payload, sender);
    }
}

/* -------------------------------- requests ------------------------------ */

export interface RequestOptions<T extends object> {
    target: number
    data?: unknown
    /** "beep" reaches players outside the current room. Default "packet". */
    transport?: "packet" | "beep"
    timeoutMs?: number
    /** Validates the response; an invalid one resolves `{ ok: false, reason: "invalid" }`. */
    schema?: Schema<T>
}

export async function request<T extends object>(name: string, options: RequestOptions<T>): Promise<RequestResult<T>> {
    const { target, data, transport = "packet", timeoutMs = DEFAULT_REQUEST_TIMEOUT, schema } = options;
    const id = randomId();
    const response = pending.open(id, target, timeoutMs);
    const envelope: RequestEnvelope = { id, name, data };
    if (transport === "beep") sendBeep(target, encodeBeep(modInfo().key, { kind: "request", envelope }));
    else sendPacket(REQUEST_PACKET, envelope, target);

    const result = await response;
    if (!result.ok || !schema) return result as RequestResult<T>;
    const validated = await validatePayload(schema, result.data, `${name} response`);
    return validated ? { ok: true, data: validated } : { ok: false, reason: "invalid" };
}

/**
 * Answers a request. The handler's return value (awaited) is sent back; `undefined` sends no
 * answer and lets the requester time out.
 */
export function onRequest<T extends object>(name: string, schema: Schema<T> | null, handler: RequestHandler<T>): () => void {
    requestHandlers.set(name, { schema, handler });
    return () => {
        if (requestHandlers.get(name)?.handler === handler) requestHandlers.delete(name);
    };
}

async function answerRequest(envelope: RequestEnvelope, sender: RequestSender, transport: "packet" | "beep"): Promise<void> {
    const registration = requestHandlers.get(envelope.name);
    if (!registration) return;
    const payload = await parse(registration.schema, envelope.data, envelope.name);
    if (payload === null) return;
    const answer = await registration.handler(payload, sender);
    if (answer === undefined) return;
    if (transport === "beep") {
        sendBeep(sender.memberNumber, encodeBeep(modInfo().key, { kind: "response", envelope: { id: envelope.id, data: answer } }));
    } else {
        sendPacket(RESPONSE_PACKET, { id: envelope.id, data: answer }, sender.memberNumber);
    }
}

function sendBeep(target: number, message: string): void {
    serverSend("AccountBeep", { MemberNumber: target, BeepType: "Leash", IsSecret: true, Message: message } as ServerAccountBeepRequest);
}

/* ---------------------------- chat messages ----------------------------- */

/** Sends an action ("* text") visible to the whole room, or to one member. */
export function sendAction(text: string, target?: number): void {
    if (!text || !ServerPlayerIsInChatRoom()) return;
    serverSend("ChatRoomChat", {
        Content: "Beep",
        Type: "Action",
        Target: target,
        Dictionary: [{ Tag: "Beep", Text: text }]
    } as ServerChatRoomMessage);
}

/** Lower-case possessive pronoun of a character ("her", "his", "their"). */
export function possessive(character: Character): string {
    return CharacterPronoun(character, "Possessive", false).toLowerCase();
}

/**
 * Shows a note in the player's own chat log. Strings are inserted as plain text (never HTML);
 * pass a Node for rich content.
 */
export function sendLocal(content: string | Node): void {
    if (!ServerPlayerIsInChatRoom()) return;
    const div = document.createElement("div");
    div.classList.add("ChatMessage", "ChatMessageLocalMessage", "up-local");
    div.dataset.time = ChatRoomCurrentTime();
    div.dataset.sender = String(Player.MemberNumber);
    if (typeof content === "string") div.textContent = content;
    else div.append(content);
    ChatRoomAppendChat(div);
}

/* -------------------------------- wiring -------------------------------- */

/** Installs the receivers. Called once by the bootstrap. */
export function startMessaging(): void {
    if (started) return;
    started = true;
    const key = modInfo().key;

    ChatRoomRegisterMessageHandler({
        Description: `${modInfo().name} packets`,
        Priority: MESSAGE_HANDLER_PRIORITY,
        Callback: (data, sender) => {
            const packet = decodePacket(key, data);
            if (!packet) return false;
            // Our own packets are echoed back by the server: swallow them.
            if (!sender.IsPlayer() && typeof sender.MemberNumber === "number") {
                void queue.run(sender.MemberNumber, () => dispatchPacket(packet.name, packet.data, sender));
            }
            return true;
        }
    });

    hook("ServerAccountBeep", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const beep = args[0];
        if (beep?.BeepType !== "Leash" || typeof beep.MemberNumber !== "number") return next(args);
        const body = decodeBeep(key, beep.Message);
        if (!body) return next(args);
        // Ours: never shown to the player nor treated as a leash.
        const from = beep.MemberNumber;
        if (body.kind === "response") {
            pending.settle(body.envelope.id, from, body.envelope.data);
        } else {
            const sender: RequestSender = {
                memberNumber: from,
                name: typeof beep.MemberName === "string" ? beep.MemberName : String(from),
                character: ChatRoomCharacter?.find((character) => character.MemberNumber === from)
            };
            void queue.run(from, () => answerRequest(body.envelope, sender, "beep"));
        }
        return undefined;
    });
}
