/**
 * Chip-style editor for the member numbers that always hold the key of a padlock.
 */
import { parseMemberNumbersInput, sanitizeMemberNumbers } from "@/core/updates";
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { nickname } from "@/sdk/characters";

export interface MemberNumbersEditorOptions {
    getNumbers(): number[]
    setNumbers(numbers: number[]): void
    /** Read-only (no key, or base lock is not exclusive). */
    disabled: boolean
    /** Shown instead of the input placeholder when disabled. */
    disabledReason: string
}

export interface MemberNumbersEditor {
    /** Adds whatever valid numbers are still typed in the input (called before saving). */
    commitPending(): void
}

const t2 = (key: string) => t(`settings.padlock_editor.${key}`);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

export function renderMemberNumbersEditor(container: HTMLElement, options: MemberNumbersEditorOptions): MemberNumbersEditor {
    const { disabled } = options;
    let input: HTMLInputElement | null = null;

    const add = (raw: string, reportInvalid: boolean): boolean => {
        const { numbers, invalid } = parseMemberNumbersInput(raw);
        if (invalid.length > 0 && reportInvalid) {
            toasts.error({ message: t2("member_numbers_invalid"), duration: 2500 });
            return false;
        }
        if (numbers.length === 0) return false;
        options.setNumbers(sanitizeMemberNumbers([...options.getNumbers(), ...numbers]));
        return true;
    };

    const render = () => {
        container.replaceChildren();
        container.classList.add("up-members");
        const numbers = options.getNumbers();

        const row = el("div", "up-row");
        input = el("input", "up-input");
        input.style.flex = "1";
        input.style.width = "auto";
        input.style.minWidth = "0";
        input.type = "text";
        input.inputMode = "numeric";
        input.disabled = disabled;
        input.placeholder = disabled ? options.disabledReason : t2("member_numbers_input_placeholder");
        const submit = () => {
            if (disabled || !input || !add(input.value, true)) return;
            input.value = "";
            render();
            input?.focus();
        };
        // BC listens to the keyboard globally: keep keystrokes inside the input.
        const isolate = (event: KeyboardEvent) => {
            event.stopPropagation();
            if (event.type === "keydown" && event.key === "Enter") {
                event.preventDefault();
                submit();
            }
        };
        for (const type of ["keydown", "keypress", "keyup"] as const) input.addEventListener(type, isolate);
        input.addEventListener("input", () => {
            if (!input) return;
            const sanitized = input.value.replace(/[^\d\s,;]/g, "");
            if (sanitized !== input.value) input.value = sanitized;
        });
        const addButton = el("button", "up-button up-button--secondary", t2("add"));
        addButton.type = "button";
        addButton.disabled = disabled;
        addButton.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            submit();
        });
        const clear = el("button", "up-button up-button--ghost", t2("clear_all"));
        clear.type = "button";
        clear.disabled = disabled || numbers.length === 0;
        clear.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (disabled) return;
            options.setNumbers([]);
            render();
        });
        row.append(input, addButton, clear);

        const chips = el("div", "up-members__chips");
        if (numbers.length === 0) {
            chips.append(el("div", "up-members__empty", disabled ? t2("member_numbers_disabled") : t2("member_numbers_empty")));
        }
        for (const memberNumber of numbers) {
            const chip = el("div", "up-members__chip");
            const roomCharacter = ChatRoomCharacter?.find((c) => c.MemberNumber === memberNumber);
            chip.append(el("span", "", roomCharacter ? `${nickname(roomCharacter)} · ${memberNumber}` : String(memberNumber)));
            if (!disabled) {
                const remove = el("button", "up-members__remove", "×");
                remove.type = "button";
                remove.title = `Remove ${memberNumber}`;
                remove.setAttribute("aria-label", `Remove ${memberNumber}`);
                remove.addEventListener("click", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    options.setNumbers(options.getNumbers().filter((n) => n !== memberNumber));
                    render();
                });
                chip.append(remove);
            }
            chips.append(chip);
        }
        container.append(row, chips);
    };

    render();
    return {
        commitPending() {
            if (!disabled && input && add(input.value, false)) input.value = "";
        }
    };
}
