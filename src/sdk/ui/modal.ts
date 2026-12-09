/**
 * DOM modal used for dialogs and the changelog. Clicks and keystrokes never leak to the BC
 * canvas underneath; Escape dismisses it.
 */
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { icon } from "./icons";
import { ensureStyles } from "./styles";

export interface ModalButton {
    text: string
    variant?: "primary" | "secondary"
    onClick?: () => void
}

export interface ModalOptions {
    title: string
    /** Paragraphs (strings, inserted as text) or ready-made nodes. */
    body: (string | Node)[]
    /** Highlight the first paragraph as a warning. */
    warning?: boolean
    buttons: ModalButton[]
    /** Close when clicking the backdrop or pressing Escape (default true). */
    dismissible?: boolean
    /** Called when the modal closes without a button (backdrop, Escape, replaced by another modal). */
    onDismiss?: () => void
}

interface OpenModal {
    element: HTMLElement
    onDismiss?: () => void
}

let current: OpenModal | null = null;

/** Mod-wide look of every modal: an image beside the title, an icon on the main button. */
export interface ModalTheme {
    mark?: string
    primaryIcon?: IconDefinition
}

let theme: ModalTheme = {};

export function setModalTheme(next: ModalTheme): void {
    theme = { ...next };
}

export function isModalOpen(): boolean {
    return current !== null;
}

function close(dismissed: boolean): void {
    const modal = current;
    if (!modal) return;
    current = null;
    modal.element.remove();
    if (dismissed) modal.onDismiss?.();
}

/** Closes the open modal, if any (counts as a dismissal). */
export function closeModal(): void {
    close(true);
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export function showModal(options: ModalOptions): void {
    close(true);
    ensureStyles();
    const dismissible = options.dismissible !== false;
    const overlay = element("div", "up-modal-overlay");
    const modal = element("div", "up-modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.tabIndex = -1;

    const frame = element("div", "up-modal__frame");
    frame.setAttribute("aria-hidden", "true");
    modal.append(frame);

    const head = element("div", "up-modal__head");
    const title = element("span", "up-modal__title", options.title);
    title.id = `up-modal-title-${Date.now()}`;
    modal.setAttribute("aria-labelledby", title.id);
    head.append(title);
    if (theme.mark) {
        const mark = element("img", "up-modal__mark");
        mark.src = theme.mark;
        mark.alt = "";
        head.append(mark);
    }
    modal.append(head);

    const body = element("div", "up-modal__body");
    options.body.forEach((content, index) => {
        if (typeof content !== "string") {
            body.append(content);
            return;
        }
        const highlight = options.warning && index === 0;
        body.append(element("p", highlight ? "up-modal__warning" : "", content));
    });
    modal.append(body);

    const footer = element("div", "up-modal__foot");
    for (const button of options.buttons) {
        const primary = button.variant !== "secondary";
        const node = element("button", primary ? "up-button up-button--primary" : "up-button", button.text);
        node.type = "button";
        if (primary && theme.primaryIcon) node.append(icon(theme.primaryIcon));
        node.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            close(false);
            button.onClick?.();
        });
        footer.append(node);
    }
    modal.append(footer);
    overlay.append(modal);

    overlay.addEventListener("click", (event) => {
        event.stopPropagation();
        if (dismissible && event.target === overlay) close(true);
    });
    // BC listens to the keyboard on the document: keep keystrokes inside the modal.
    for (const type of ["keydown", "keypress", "keyup"] as const) {
        overlay.addEventListener(type, (event) => {
            event.stopPropagation();
            if (type === "keydown" && event.key === "Escape" && dismissible) {
                event.preventDefault();
                close(true);
            }
        });
    }

    document.body.append(overlay);
    current = { element: overlay, onDismiss: options.onDismiss };
    (modal.querySelector("input, textarea") as HTMLElement | null ?? modal).focus();
}
