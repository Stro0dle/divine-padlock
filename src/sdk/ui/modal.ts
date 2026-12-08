/**
 * DOM modal used for dialogs and the changelog. Clicks and keystrokes never leak to the BC
 * canvas underneath; Escape dismisses it.
 */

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

function styled<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    Object.assign(element.style, style);
    if (text !== undefined) element.textContent = text;
    return element;
}

export function showModal(options: ModalOptions): void {
    close(true);
    const dismissible = options.dismissible !== false;
    const overlay = styled("div", {
        position: "fixed", inset: "0", background: "rgba(0, 0, 0, 0.72)", display: "flex",
        alignItems: "center", justifyContent: "center", zIndex: "100000", padding: "20px",
        fontFamily: "var(--up-font, sans-serif)"
    });
    const modal = styled("div", {
        width: "100%", maxWidth: "560px", background: "#ffffff", borderRadius: "12px",
        border: "3px solid var(--up-accent, #8a5a1c)", boxShadow: "0 20px 45px rgba(0, 0, 0, 0.45)", overflow: "hidden"
    });
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.tabIndex = -1;

    const title = styled("div", {
        background: "var(--up-accent, #8a5a1c)", color: "#ffffff", padding: "16px 22px", fontSize: "20px", fontWeight: "bold"
    }, options.title);
    title.id = `up-modal-title-${Date.now()}`;
    modal.setAttribute("aria-labelledby", title.id);
    modal.append(title);

    const body = styled("div", {
        padding: "20px 22px", color: "#111827", fontSize: "16px", lineHeight: "1.55",
        display: "flex", flexDirection: "column", gap: "12px", maxHeight: "65vh", overflowY: "auto"
    });
    options.body.forEach((content, index) => {
        if (typeof content !== "string") {
            body.append(content);
            return;
        }
        const highlight = options.warning && index === 0;
        body.append(styled("p", highlight
            ? { margin: "0", fontWeight: "bold", color: "#9f1239", background: "#fff1f2", border: "1px solid #fecdd3", borderRadius: "8px", padding: "12px 14px" }
            : { margin: "0" }, content));
    });
    modal.append(body);

    const footer = styled("div", {
        display: "flex", justifyContent: "flex-end", gap: "12px", padding: "14px 22px 20px",
        background: "#f9fafb", borderTop: "1px solid #e5e7eb"
    });
    for (const button of options.buttons) {
        const primary = button.variant !== "secondary";
        const element = styled("button", {
            padding: "10px 18px", borderRadius: "8px", fontSize: "15px", fontWeight: "bold", cursor: "pointer",
            border: primary ? "none" : "1px solid #d1d5db",
            background: primary ? "var(--up-accent, #8a5a1c)" : "#ffffff",
            color: primary ? "#ffffff" : "#111827"
        }, button.text);
        element.type = "button";
        element.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            close(false);
            button.onClick?.();
        });
        footer.append(element);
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
