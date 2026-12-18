type AnyListener = (...args: unknown[]) => void;
type AnySocket = { prependAny?: (listener: AnyListener) => unknown; listenersAny?: () => AnyListener[] };

const received = new WeakSet<object>();
let tracking = false;

const listener: AnyListener = (_event, ...args) => {
    for (const arg of args) if (typeof arg === "object" && arg !== null) received.add(arg);
};

export function trackServerEvents(): void {
    const socket = (globalThis as { ServerSocket?: AnySocket | null }).ServerSocket;
    if (typeof socket?.prependAny !== "function") return;
    if (tracking && socket.listenersAny?.().includes(listener) !== false) return;
    socket.prependAny(listener);
    tracking = true;
}

export function fromServer(data: unknown): boolean {
    if (!tracking) return true;
    return typeof data === "object" && data !== null && received.has(data);
}
