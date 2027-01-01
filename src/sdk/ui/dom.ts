import { logger } from "@/sdk/log";
import type { Placement } from "./layout";

export interface Placed {
    element: HTMLElement
    placement: Placement
    positioned: boolean
}

export class Scope {
    public readonly placed: Placed[] = [];
    public readonly elements: Element[] = [];
    public readonly disposers: (() => void)[] = [];
    public readonly refreshers: (() => void)[] = [];

    public dispose(): void {
        for (const dispose of this.disposers.splice(0).reverse()) {
            try {
                dispose();
            } catch (error) {
                logger.error("Screen cleanup failed:", error);
            }
        }
        for (const element of this.elements.splice(0)) element.remove();
        this.placed.length = 0;
        this.refreshers.length = 0;
    }
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

const NO_AUTOFILL: Readonly<Record<string, string>> = {
    "autocomplete": "off",
    "data-bwignore": "true",
    "data-1p-ignore": "true",
    "data-lpignore": "true",
    "data-protonpass-ignore": "true",
    "data-form-type": "other"
};

export function blockAutofill(element: HTMLElement): void {
    for (const [name, value] of Object.entries(NO_AUTOFILL)) element.setAttribute(name, value);
}

export function safely<T>(read: () => T, fallback: T): T {
    try {
        return read();
    } catch {
        return fallback;
    }
}

export function canAnimate(): boolean {
    return typeof Element.prototype.animate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const DISABLED_ATTR = "aria-disabled";

export function isDisabledElement(element: Element): boolean {
    return element.getAttribute(DISABLED_ATTR) === "true";
}
