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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    Object.assign(element.style, style);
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
        Object.assign(container.style, {
            display: "flex", flexDirection: "column", boxSizing: "border-box", gap: "10px", padding: "12px",
            overflow: "hidden", border: "2px solid #1f2937", background: disabled ? "#f3f4f6" : "#ffffff",
            fontFamily: CommonGetFontName()
        });
        const numbers = options.getNumbers();

        const header = el("div", { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" });
        header.append(el("div", { fontWeight: "bold", fontSize: "0.95em", color: "#111827" }, t2("member_numbers")));
        const clear = el("button", {
            padding: "4px 10px", border: "1px solid #374151", borderRadius: "4px", fontSize: "0.8em"
        }, t2("clear_all"));
        clear.type = "button";
        clear.disabled = disabled || numbers.length === 0;
        Object.assign(clear.style, clear.disabled
            ? { background: "#e5e7eb", color: "#9ca3af", cursor: "not-allowed" }
            : { background: "#1f2937", color: "#ffffff", cursor: "pointer" });
        clear.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (disabled) return;
            options.setNumbers([]);
            render();
        });
        header.append(clear);

        const row = el("div", { display: "flex", gap: "8px", alignItems: "center" });
        input = el("input", {
            flex: "1", minWidth: "0", padding: "8px 10px", border: "1.5px solid #374151", borderRadius: "4px",
            fontSize: "0.9em", color: "#111827", outline: "none", background: disabled ? "#e5e7eb" : "#ffffff"
        });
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
        const addButton = el("button", {
            padding: "8px 16px", border: "1.5px solid #111827", borderRadius: "4px", fontWeight: "bold", fontSize: "0.9em",
            background: disabled ? "#d1d5db" : "#111827", color: disabled ? "#6b7280" : "#ffffff",
            cursor: disabled ? "not-allowed" : "pointer"
        }, t2("add"));
        addButton.type = "button";
        addButton.disabled = disabled;
        addButton.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            submit();
        });
        row.append(input, addButton);

        const chips = el("div", {
            flex: "1", overflowY: "auto", display: "flex", flexWrap: "wrap", alignContent: "flex-start", gap: "8px",
            padding: "6px", border: "1px solid #d1d5db", borderRadius: "4px", background: disabled ? "#e5e7eb" : "#f9fafb"
        });
        if (numbers.length === 0) {
            chips.append(el("div", { color: "#6b7280", fontSize: "0.85em", padding: "4px" },
                disabled ? t2("member_numbers_disabled") : t2("member_numbers_empty")));
        }
        for (const memberNumber of numbers) {
            const chip = el("div", {
                display: "inline-flex", alignItems: "center", gap: "6px", padding: "4px 10px", borderRadius: "999px",
                background: "#1f2937", color: "#ffffff", fontSize: "0.85em"
            });
            const roomCharacter = ChatRoomCharacter?.find((c) => c.MemberNumber === memberNumber);
            chip.append(el("span", {}, roomCharacter ? `${memberNumber} (${nickname(roomCharacter)})` : String(memberNumber)));
            if (!disabled) {
                const remove = el("button", {
                    border: "none", background: "transparent", color: "#fca5a5", fontWeight: "bold", fontSize: "1.1em",
                    lineHeight: "1", cursor: "pointer", padding: "0 2px"
                }, "×");
                remove.type = "button";
                remove.title = `Remove ${memberNumber}`;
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
        container.append(header, row, chips);
    };

    render();
    return {
        commitPending() {
            if (!disabled && input && add(input.value, false)) input.value = "";
        }
    };
}
