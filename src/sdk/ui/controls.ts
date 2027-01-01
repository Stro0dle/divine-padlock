import { blockAutofill, el, isDisabledElement } from "./dom";
import type { ButtonOptions, InputOptions, RowOptions, SectionOptions, SelectOptions } from "./options";

export function tooltip(host: HTMLElement, text: string | undefined): void {
    if (!text) return;
    host.append(el("span", "up-tooltip", text));
    host.setAttribute("aria-label", text);
}

export function buttonElement(options: ButtonOptions): HTMLAnchorElement | HTMLButtonElement {
    const element = document.createElement(options.href ? "a" : "button") as HTMLAnchorElement | HTMLButtonElement;
    element.className = `up-button up-button--${options.variant ?? "secondary"}`;
    if (element instanceof HTMLButtonElement) element.type = "button";
    else {
        element.href = options.href!;
        element.target = "_blank";
        element.rel = "noopener noreferrer";
    }
    if (options.icon) {
        if (typeof options.icon === "string") {
            const img = el("img");
            img.src = options.icon;
            img.alt = "";
            element.append(img);
        } else {
            element.append(options.icon);
        }
        if (!options.text) element.classList.add("up-button--icon");
    }
    if (options.text) element.append(el("span", "up-button__label", options.text));
    tooltip(element, options.tooltip);
    element.addEventListener("click", (event) => {
        if (isDisabledElement(element)) {
            event.preventDefault();
            return;
        }
        if (!options.href) options.onClick?.();
    });
    return element;
}

export function inputElement(options: InputOptions): HTMLInputElement | HTMLTextAreaElement {
    const element = options.multiline ? el("textarea", "up-input") : el("input", "up-input");
    if (element instanceof HTMLInputElement) {
        element.type = options.type ?? "text";
        if (options.inputMode) element.inputMode = options.inputMode;
    }
    element.value = options.value ?? "";
    if (options.placeholder) element.placeholder = options.placeholder;
    if (options.maxLength !== undefined) element.maxLength = options.maxLength;
    element.spellcheck = false;
    blockAutofill(element);
    if (options.masked) {
        element.classList.add("up-input--masked");
        element.autocapitalize = "off";
    }
    if (options.onInput) element.addEventListener("input", () => options.onInput!(element.value));
    if (options.onChange) element.addEventListener("change", () => options.onChange!(element.value));
    return element;
}

export function selectElement(options: SelectOptions): HTMLSelectElement {
    const element = el("select", "up-input");
    const groups = new Map<string, HTMLOptGroupElement>();
    for (const option of options.options) {
        const node = el("option", "", option.label);
        node.value = option.value;
        node.disabled = !!option.disabled;
        if (option.group === undefined) {
            element.append(node);
            continue;
        }
        let group = groups.get(option.group);
        if (!group) {
            group = el("optgroup");
            group.label = option.group;
            groups.set(option.group, group);
            element.append(group);
        }
        group.append(node);
    }
    element.value = options.value;
    element.addEventListener("change", () => options.onChange?.(element.value));
    return element;
}

export function sectionElement(options: SectionOptions): { element: HTMLElement; body: HTMLElement } {
    const element = el("section", "up-section");
    if (options.title || options.aside?.length) {
        const head = el("div", "up-section__head");
        head.append(el("h2", "up-section__title", options.title ?? ""));
        if (options.aside?.length) {
            const aside = el("div", "up-section__aside");
            aside.append(...options.aside);
            head.append(aside);
        }
        element.append(head);
    }
    if (options.description) element.append(el("p", "up-section__description", options.description));
    const body = el("div", "up-section__body");
    element.append(body);
    return { element, body };
}

export function rowElement(options: RowOptions): { element: HTMLElement; slot: HTMLElement } {
    const element = el("div", "up-form-row");
    const texts = el("div", "up-form-row__texts");
    texts.append(el("p", "up-form-row__label", options.label));
    if (options.description) texts.append(el("p", "up-form-row__description", options.description));
    const slot = el("div", "up-form-row__control");
    element.append(texts, slot);
    return { element, slot };
}
