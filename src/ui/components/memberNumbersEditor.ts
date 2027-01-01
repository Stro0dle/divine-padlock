import { parseMemberNumbersInput, sanitizeMemberNumbers } from "@/core/updates";
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { nickname } from "@/sdk/characters";
import { blockAutofill, el } from "@/sdk/ui/dom";

interface MemberNumbersEditorOptions {
    getNumbers(): number[]
    setNumbers(numbers: number[]): void
    disabled: boolean
    disabledReason: string
    wearer?: number
}

export interface MemberNumbersEditor {
    commitPending(): void
}

const t2 = (key: string) => t(`settings.padlock_editor.${key}`);

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
    });
    return node;
}

function memberChips(numbers: readonly number[], disabled: boolean, onRemove: (member: number) => void): HTMLElement {
    const chips = el("div", "up-members__chips");
    if (numbers.length === 0) {
        chips.append(el("div", "up-members__empty", disabled ? t2("member_numbers_disabled") : t2("member_numbers_empty")));
    }
    for (const memberNumber of numbers) {
        const chip = el("div", "up-members__chip");
        const roomCharacter = ChatRoomCharacter?.find((c) => c.MemberNumber === memberNumber);
        chip.append(el("span", "", roomCharacter ? `${nickname(roomCharacter)} · ${memberNumber}` : String(memberNumber)));
        if (!disabled) {
            const remove = button("up-members__remove", "×", () => onRemove(memberNumber));
            remove.title = t("settings.padlock_editor.remove_member", { number: memberNumber });
            remove.setAttribute("aria-label", remove.title);
            chip.append(remove);
        }
        chips.append(chip);
    }
    return chips;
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
        const allowed = numbers.filter((member) => member !== options.wearer);
        if (allowed.length < numbers.length && reportInvalid) {
            toasts.error({ message: t2("member_numbers_wearer"), duration: 2500 });
            return false;
        }
        if (allowed.length === 0) return false;
        options.setNumbers(sanitizeMemberNumbers([...options.getNumbers(), ...allowed]));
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
        blockAutofill(input);
        input.disabled = disabled;
        input.placeholder = disabled ? options.disabledReason : t2("member_numbers_input_placeholder");
        const submit = () => {
            if (disabled || !input || !add(input.value, true)) return;
            input.value = "";
            render();
            input?.focus();
        };
        // BC listens to the keyboard globally.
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
        const addButton = button("up-button up-button--secondary", t2("add"), submit);
        addButton.disabled = disabled;
        const clear = button("up-button up-button--ghost", t2("clear_all"), () => {
            if (disabled) return;
            options.setNumbers([]);
            render();
        });
        clear.disabled = disabled || numbers.length === 0;
        row.append(input, addButton, clear);

        container.append(row, memberChips(numbers, disabled, (member) => {
            options.setNumbers(options.getNumbers().filter((n) => n !== member));
            render();
        }));
    };

    render();
    return {
        commitPending() {
            if (!disabled && input && add(input.value, false)) input.value = "";
        }
    };
}
