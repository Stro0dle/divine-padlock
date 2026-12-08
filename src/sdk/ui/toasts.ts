/** Toast notifications (top-right). Click a toast to dismiss it. */
import { randomId } from "../async";

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastOptions {
    title?: string
    message: string
    /** Milliseconds; default 4000. */
    duration?: number
}

const CONTAINER_ID = "up-toasts";
const open = new Map<string, HTMLElement>();

function container(): HTMLElement {
    let element = document.getElementById(CONTAINER_ID);
    if (!element) {
        element = document.createElement("div");
        element.id = CONTAINER_ID;
        element.className = "up-toasts";
        element.setAttribute("role", "status");
        element.setAttribute("aria-live", "polite");
        document.body.append(element);
    }
    return element;
}

function dismiss(id: string): void {
    open.get(id)?.remove();
    open.delete(id);
}

function show(kind: ToastKind | "spinner", options: Omit<ToastOptions, "duration">, duration: number | null): string {
    const id = randomId();
    const toast = document.createElement("div");
    toast.className = `up-toast up-toast--${kind}`;
    if (kind === "spinner") {
        const spinner = document.createElement("div");
        spinner.className = "up-toast__spinner";
        toast.append(spinner);
    }
    const content = document.createElement("div");
    if (options.title) {
        const title = document.createElement("p");
        title.className = "up-toast__title";
        title.textContent = options.title;
        content.append(title);
    }
    const message = document.createElement("p");
    message.className = "up-toast__message";
    message.textContent = options.message;
    content.append(message);
    toast.append(content);
    toast.addEventListener("click", (event) => {
        event.stopPropagation();
        dismiss(id);
    });
    container().append(toast);
    open.set(id, toast);
    if (duration !== null) setTimeout(() => dismiss(id), duration);
    return id;
}

const DEFAULT_DURATION = 4000;

export const toasts = {
    info: (options: ToastOptions) => void show("info", options, options.duration ?? DEFAULT_DURATION),
    success: (options: ToastOptions) => void show("success", options, options.duration ?? DEFAULT_DURATION),
    warning: (options: ToastOptions) => void show("warning", options, options.duration ?? DEFAULT_DURATION),
    error: (options: ToastOptions) => void show("error", options, options.duration ?? DEFAULT_DURATION),
    /** Stays until {@link toasts.dismiss} (or a click). Returns its id. */
    spinner: (options: Omit<ToastOptions, "duration">): string => show("spinner", options, null),
    dismiss
};
