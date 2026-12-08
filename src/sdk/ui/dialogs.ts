/** Promise-based confirm / prompt dialogs. Dismissing resolves as "cancel". */
import { closeModal, showModal } from "./modal";

export interface DialogTexts {
    title?: string
    ok?: string
    cancel?: string
}

const DEFAULTS = { title: "Confirm", ok: "OK", cancel: "Cancel" };

export function confirmDialog(message: string, texts: DialogTexts = {}): Promise<boolean> {
    const { title, ok, cancel } = { ...DEFAULTS, ...texts };
    return new Promise((resolve) => {
        showModal({
            title,
            body: [message],
            buttons: [
                { text: cancel, variant: "secondary", onClick: () => resolve(false) },
                { text: ok, onClick: () => resolve(true) }
            ],
            onDismiss: () => resolve(false)
        });
    });
}

export interface PromptOptions extends DialogTexts {
    value?: string
    maxLength?: number
}

/** Resolves the trimmed text, or `null` when cancelled. */
export function promptDialog(message: string, options: PromptOptions = {}): Promise<string | null> {
    const { title, ok, cancel } = { ...DEFAULTS, ...options };
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "text";
        input.value = options.value ?? "";
        if (options.maxLength) input.maxLength = options.maxLength;
        Object.assign(input.style, {
            width: "100%", padding: "10px 12px", fontSize: "16px", borderRadius: "6px",
            border: "2px solid #1f2937", outline: "none", boxSizing: "border-box"
        });
        const submit = () => resolve(input.value.trim());
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
            closeModal(); // its "dismiss" resolution comes second and is ignored
        });
        const label = document.createElement("p");
        label.style.margin = "0";
        label.textContent = message;
        showModal({
            title,
            body: [label, input],
            buttons: [
                { text: cancel, variant: "secondary", onClick: () => resolve(null) },
                { text: ok, onClick: submit }
            ],
            onDismiss: () => resolve(null)
        });
    });
}
