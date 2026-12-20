import { faCheck, faExclamation, faInfo, faXmark, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { randomId } from "@/sdk/async";
import { canAnimate, el } from "./dom";
import { icon } from "./icons";
import { canvasRect, sizeUnit, viewportSize } from "./layout";

type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastOptions {
    title?: string
    message: string
    duration?: number
}

const CONTAINER_ID = "up-toasts";
const SEALS: Record<ToastKind, IconDefinition> = { info: faInfo, success: faCheck, warning: faExclamation, error: faXmark };
const TOP = 0.075;
const SIDE = 0.015;
const MAX_WIDTH = 0.42;
const MIN_FONT = 13;
const LEAVE_MS = 220;
const open = new Map<string, HTMLElement>();

function place(element: HTMLElement): void {
    const viewport = viewportSize();
    const canvas = canvasRect() ?? { left: 0, top: 0, ...viewport };
    const font = Math.max(MIN_FONT, sizeUnit(canvas) * 1.6);
    Object.assign(element.style, {
        top: `${canvas.top + canvas.height * TOP}px`,
        right: `${viewport.width - canvas.left - canvas.width * (1 - SIDE)}px`,
        width: `${Math.min(font * 26, canvas.width * MAX_WIDTH)}px`,
        fontSize: `${font}px`
    });
}

function container(): HTMLElement {
    const existing = document.getElementById(CONTAINER_ID);
    if (existing) return existing;
    const element = el("div", "up-toasts");
    element.id = CONTAINER_ID;
    element.setAttribute("role", "status");
    element.setAttribute("aria-live", "polite");
    document.body.append(element);
    window.addEventListener("resize", () => place(element));
    return element;
}

function dismiss(id: string): void {
    const toast = open.get(id);
    if (!toast) return;
    open.delete(id);
    if (!canAnimate()) {
        toast.remove();
        return;
    }
    toast.style.pointerEvents = "none";
    const leave = toast.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(1.5em)" }], { duration: LEAVE_MS, easing: "ease-in" });
    leave.onfinish = () => toast.remove();
}

function seal(kind: ToastKind | "spinner"): HTMLElement {
    if (kind === "spinner") return el("div", "up-toast__spinner");
    const element = el("div", "up-toast__seal");
    element.append(icon(SEALS[kind]));
    return element;
}

function show(kind: ToastKind | "spinner", options: Omit<ToastOptions, "duration">, duration: number | null): string {
    const id = randomId();
    const toast = el("div", `up-toast up-toast--${kind}`);
    const content = el("div", "up-toast__text");
    if (options.title) content.append(el("p", "up-toast__title", options.title));
    content.append(el("p", "up-toast__message", options.message));
    toast.append(seal(kind), content);
    toast.addEventListener("click", (event) => {
        event.stopPropagation();
        dismiss(id);
    });
    const stack = container();
    place(stack);
    stack.append(toast);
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
    spinner: (options: Omit<ToastOptions, "duration">): string => show("spinner", options, null),
    dismiss
};
