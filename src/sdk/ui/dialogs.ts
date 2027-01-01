import { blockAutofill } from "./dom";
import { closeModal, showModal } from "./modal";
import { uiTexts } from "./texts";

export interface DialogTexts {
    title?: string
    ok?: string
    cancel?: string
}

const defaults = () => ({ title: uiTexts.confirm(), ok: uiTexts.ok(), cancel: uiTexts.cancel() });

export function confirmDialog(message: string, texts: DialogTexts = {}): Promise<boolean> {
    const { title, ok, cancel } = { ...defaults(), ...texts };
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

export function promptDialog(message: string, options: PromptOptions = {}): Promise<string | null> {
    const { title, ok, cancel } = { ...defaults(), ...options };
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "text";
        input.value = options.value ?? "";
        if (options.maxLength) input.maxLength = options.maxLength;
        input.className = "up-input";
        blockAutofill(input);
        const submit = () => resolve(input.value.trim());
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
            closeModal();
        });
        const label = document.createElement("p");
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
