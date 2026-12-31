import { hook, HookPriority, modInfo } from "./mod";
import { randomId } from "./async";
import { logger } from "./log";
import { decodeBeep, decodePacket, encodeBeep, encodePacket, KeyedQueue, parseRequestEnvelope, parseResponseEnvelope, PendingRequests, REQUEST_PACKET, RESPONSE_PACKET, type RequestEnvelope, type RequestResult } from "./protocol";
import { validatePayload, type Schema } from "./validation";

export type { RequestResult } from "./protocol";

export interface RequestSender {
    memberNumber: number
    name: string
    character?: Character
}

type PacketHandler<T> = (data: T, sender: Character) => unknown;
type RequestHandler<T> = (data: T, sender: RequestSender) => unknown;

interface Registration<H> {
    schema: Schema<object> | null
    handler: H
}

const serverSend = ServerSend as <E extends keyof ClientToServerEvents>(
    event: E, ...args: Parameters<ClientToServerEvents[E]>
) => void;

const DEFAULT_REQUEST_TIMEOUT = 6000;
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

export function onPacket<T extends object>(name: string, schema: Schema<T> | null, handler: PacketHandler<T>): () => void {
    const list = packetHandlers.get(name) ?? [];
    packetHandlers.set(name, list);
    const entry: Registration<PacketHandler<any>> = { schema, handler };
    list.push(entry);
    return remover(list, entry);
}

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

export interface RequestOptions<T extends object> {
    target: number
    data?: unknown
    transport?: "packet" | "beep"
    timeoutMs?: number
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

export function sendTextBeep(target: number, message: string): void {
    serverSend("AccountBeep", { MemberNumber: target, BeepType: "", Message: message } as ServerAccountBeepRequest);
}

export function sendAction(text: string, target?: number): void {
    if (!text || !ServerPlayerIsInChatRoom()) return;
    serverSend("ChatRoomChat", {
        Content: "Beep",
        Type: "Action",
        Target: target,
        Dictionary: [{ Tag: "Beep", Text: text }]
    } as ServerChatRoomMessage);
}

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
            // The server echoes our own packets back.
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
