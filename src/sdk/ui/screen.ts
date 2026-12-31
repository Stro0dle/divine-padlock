import { logger } from "@/sdk/log";
import { CANVAS_HEIGHT, CANVAS_WIDTH, canvasRect, computeBox, viewportSize } from "./layout";
import { ensureStyles } from "./styles";
import { closeBook, openBook, ornament, spreadElement, tocEntry, turnPage, type Spread } from "./book";
import { uiTexts } from "./texts";
import { DISABLED_ATTR, el, isDisabledElement, safely, Scope, type Placed } from "./dom";
import { buttonElement, inputElement, rowElement, sectionElement, selectElement, tooltip } from "./controls";
import { currentScreen, noteRun, openScreen, switchTo } from "./host";
import type { Box, ButtonOptions, InputOptions, NavHandle, NavItem, NavOptions, RowOptions, SectionOptions, SegmentedOptions, SelectOptions, TextOptions, ToggleOptions } from "./options";

const SHELL_FONT_SIZE = 2.2;

export abstract class Screen {
    public abstract get title(): string;
    protected get subtitle(): string {
        return "";
    }
    protected get brandImage(): string | null {
        return null;
    }
    public returnTo: Screen | null = null;

    private body!: HTMLElement;
    private headSlot!: HTMLElement;
    private toc!: HTMLElement;
    private spread!: Spread;
    private stopTurn = () => {};

    private root = new Scope();
    private scope = this.root;
    private pageScope: Scope | null = null;
    private pageRun: (() => void) | null = null;

    protected onLoad?(): void;
    protected onRun?(): void;
    protected onClick?(): void;
    protected onUnload?(): void;
    protected onExit?(): void;

    public load(): void {
        this.build();
        this.stopTurn = openBook(this.spread, this.brandImage, this.title);
    }

    private build(): void {
        ensureStyles();
        this.root = new Scope();
        this.scope = this.root;
        this.pageScope = null;
        this.pageRun = null;
        this.buildShell();
        this.root.disposers.push(() => this.stopTurn());
        this.listen(window, "resize", () => this.relayout());
        this.onLoad?.();
    }

    public run(): void {
        noteRun(this);
        for (const refresh of this.root.refreshers) refresh();
        if (this.pageScope) for (const refresh of this.pageScope.refreshers) refresh();
        this.onRun?.();
        this.pageRun?.();
    }

    public click(): void {
        this.onClick?.();
    }

    public unload(): void {
        try {
            this.onUnload?.();
        } finally {
            this.root.dispose();
            this.scope = this.root;
            this.pageScope = null;
            this.pageRun = null;
        }
    }

    protected reload(): void {
        this.unload();
        this.build();
    }

    public close(): void {
        if (this.spread.book.inert) return;
        this.spread.book.inert = true;
        this.stopTurn();
        this.stopTurn = closeBook(this.spread, this.brandImage, this.title, () => this.exit());
    }

    public exit(): void {
        this.onExit?.();
        if (currentScreen() === this) switchTo(this.returnTo);
    }

    protected open(screen: Screen): void {
        openScreen(screen);
    }

    public relayout(): void {
        const canvas = canvasRect();
        if (!canvas) return;
        const viewport = viewportSize();
        const scopes = this.pageScope ? [this.root, this.pageScope] : [this.root];
        for (const scope of scopes) {
            for (const { element, placement, positioned } of scope.placed) {
                Object.assign(element.style, computeBox(placement, canvas, viewport, positioned));
            }
        }
    }

    private buildShell(): void {
        const shell = this.mount(el("div", "up-shell"), { x: 0, y: 0, width: CANVAS_WIDTH, height: CANVAS_HEIGHT, fontSize: SHELL_FONT_SIZE });
        this.spread = spreadElement();
        const { book, left, right, clasp } = this.spread;
        const brand = el("div", "up-brand");
        const image = this.brandImage;
        if (image) {
            const mark = el("img", "up-brand__mark");
            mark.src = image;
            mark.alt = "";
            brand.append(mark);
        }
        const title = el("p", "up-brand__title", this.title);
        title.title = this.title;
        brand.append(title);
        this.headSlot = el("div", "up-book__head");
        this.toc = el("nav", "up-toc");
        const foot = el("div", "up-book__foot");
        if (this.subtitle) foot.append(el("span", "up-book__subtitle", this.subtitle));
        const contents = el("div", "up-book__contents");
        contents.append(brand, this.headSlot, this.toc, foot);
        left.append(contents);

        this.body = el("div", "up-main");
        right.append(this.body);

        clasp.setAttribute("aria-label", uiTexts.back());
        tooltip(clasp, uiTexts.back());
        clasp.addEventListener("click", () => this.close());
        shell.append(book);
    }

    protected listen<K extends keyof WindowEventMap>(target: Window, type: K, listener: (event: WindowEventMap[K]) => void): void;
    protected listen(target: EventTarget, type: string, listener: (event: Event) => void): void;
    protected listen(target: EventTarget, type: string, listener: (event: any) => void): void {
        target.addEventListener(type, listener);
        this.scope.disposers.push(() => target.removeEventListener(type, listener));
    }

    protected onDispose(dispose: () => void): void {
        this.scope.disposers.push(dispose);
    }

    protected onRefresh(refresh: () => void): void {
        this.scope.refreshers.push(refresh);
    }

    private watchDisabled(element: HTMLElement, disabled: (() => boolean) | undefined, apply?: (disabled: boolean) => void): void {
        if (!disabled) return;
        let last: boolean | null = null;
        const refresh = () => {
            const value = safely(() => !!disabled(), true);
            if (value === last) return;
            last = value;
            element.setAttribute(DISABLED_ATTR, String(value));
            apply?.(value);
        };
        refresh();
        this.scope.refreshers.push(refresh);
    }

    protected mount<E extends HTMLElement>(element: E, box: Box): E {
        element.classList.add("up-el");
        if (box.className) element.classList.add(...box.className.split(" ").filter(Boolean));
        if (box.style) Object.assign(element.style, box.style);
        (box.parent ?? document.body).append(element);
        const placed: Placed = { element, placement: box, positioned: !box.parent };
        this.scope.placed.push(placed);
        this.scope.elements.push(element);
        const canvas = canvasRect();
        if (canvas) Object.assign(element.style, computeBox(box, canvas, viewportSize(), placed.positioned));
        return element;
    }


    protected button(options: ButtonOptions): HTMLElement {
        const element = buttonElement(options);
        this.watchDisabled(element, options.disabled);
        return this.mount(element, options);
    }

    protected text(options: TextOptions): HTMLElement {
        const element = el(options.tag ?? "p", `up-text${options.tone ? ` up-text--${options.tone}` : ""}`, options.text);
        if (options.align) element.style.textAlign = options.align;
        return this.mount(element, options);
    }

    protected input(options: InputOptions): HTMLInputElement | HTMLTextAreaElement {
        const element = inputElement(options);
        this.watchDisabled(element, options.disabled, (disabled) => {
            element.disabled = disabled;
        });
        return this.mount(element, options);
    }

    protected toggle(options: ToggleOptions): HTMLElement {
        const element = el("div", "up-switch");
        element.setAttribute("role", "switch");
        element.tabIndex = 0;
        const texts = el("div", "up-switch__texts");
        texts.append(el("p", "up-switch__label", options.label));
        if (options.description) texts.append(el("p", "up-switch__description", options.description));
        element.append(texts, el("span", "up-switch__track"));

        const read = typeof options.checked === "function" ? options.checked : null;
        let checked = read ? safely(read, false) : (options.checked as boolean);
        const render = () => {
            if (read) checked = safely(read, checked);
            const value = String(checked);
            if (element.getAttribute("aria-checked") !== value) element.setAttribute("aria-checked", value);
        };
        const flip = () => {
            if (isDisabledElement(element)) return;
            checked = !checked;
            element.setAttribute("aria-checked", String(checked));
            options.onChange?.(checked);
        };
        element.addEventListener("click", flip);
        element.addEventListener("keydown", (event) => {
            if (event.key !== " " && event.key !== "Enter") return;
            event.preventDefault();
            flip();
        });
        render();
        if (read) this.scope.refreshers.push(render);
        this.watchDisabled(element, options.disabled);
        return this.mount(element, options);
    }

    protected segmented<T>(options: SegmentedOptions<T>): HTMLElement {
        if (options.menu) return this.popup(options);
        const element = el("div", "up-seg");
        element.setAttribute("role", "radiogroup");
        if (options.label) element.setAttribute("aria-label", options.label);
        const read = typeof options.value === "function" ? (options.value as () => T) : null;
        let value = read ? read() : (options.value as T);

        const buttons = options.items.map((item) => {
            const button = el("button", "up-seg__opt", item.label);
            button.type = "button";
            button.setAttribute("role", "radio");
            button.addEventListener("click", () => {
                if (button.disabled || item.value === value) return;
                value = item.value;
                render();
                options.onChange?.(item.value);
            });
            element.append(button);
            return button;
        });
        const render = () => {
            if (read) value = safely(read, value);
            buttons.forEach((button, index) => {
                const item = options.items[index];
                const disabled = safely(() => !!options.isDisabled?.(item.value), true);
                if (button.disabled !== disabled) button.disabled = disabled;
                const checked = String(item.value === value);
                if (button.getAttribute("aria-checked") !== checked) button.setAttribute("aria-checked", checked);
            });
        };
        render();
        this.scope.refreshers.push(render);
        return this.mount(element, options);
    }

    private popup<T>(options: SegmentedOptions<T>): HTMLElement {
        const element = el("select", "up-input up-popup");
        if (options.label) element.setAttribute("aria-label", options.label);
        const read = typeof options.value === "function" ? (options.value as () => T) : null;
        let value = read ? read() : (options.value as T);
        options.items.forEach((item, index) => {
            const option = el("option", "", item.label);
            option.value = String(index);
            element.append(option);
        });
        element.addEventListener("change", () => {
            const item = options.items[element.selectedIndex];
            if (!item || item.value === value) return;
            value = item.value;
            options.onChange?.(item.value);
        });
        const render = () => {
            if (read) value = safely(read, value);
            let allDisabled = true;
            options.items.forEach((item, index) => {
                const disabled = safely(() => !!options.isDisabled?.(item.value), true);
                if (!disabled) allDisabled = false;
                const option = element.options[index];
                if (option.disabled !== disabled) option.disabled = disabled;
            });
            if (element.disabled !== allDisabled) element.disabled = allDisabled;
            const index = options.items.findIndex((item) => item.value === value);
            if (element.selectedIndex !== index && document.activeElement !== element) element.selectedIndex = index;
        };
        render();
        this.scope.refreshers.push(render);
        return this.mount(element, options);
    }

    protected select(options: SelectOptions): HTMLSelectElement {
        return this.mount(selectElement(options), options);
    }

    protected container(options: Box = {}): HTMLDivElement {
        return this.mount(el("div"), options);
    }

    protected section(options: SectionOptions): HTMLElement {
        const { element, body } = sectionElement(options);
        this.mount(element, options);
        return body;
    }

    protected row(options: RowOptions): HTMLElement {
        const { element, slot } = rowElement(options);
        this.mount(element, options);
        return slot;
    }

    protected pageHead(title: string, text?: string): void {
        const head = this.mount(el("div", "up-page-head"), { parent: this.headSlot });
        head.append(el("h1", "up-page-head__title", title), ornament());
        if (text) head.append(el("p", "up-page-head__text", text));
    }

    protected nav(options: NavOptions): NavHandle {
        const page = this.body;
        const owner = this.scope;
        let active: { index: number; scope: Scope; item: NavItem } | null = null;

        const close = () => {
            if (!active) return;
            const { item, scope } = active;
            active = null;
            this.pageRun = null;
            this.pageScope = null;
            try {
                item.unload?.();
            } finally {
                scope.dispose();
                page.replaceChildren();
            }
        };
        const turnTo = (index: number) => {
            if (!active || index === active.index || this.spread.book.inert) return;
            this.stopTurn();
            this.stopTurn = turnPage(this.spread, index > active.index, () => select(index));
        };
        const buttons = options.items.map((item, index) => this.toc.appendChild(tocEntry(item.label, index, () => turnTo(index))));

        const select = (index: number) => {
            const item = options.items[index];
            close();
            buttons.forEach((button, i) => {
                if (i === index) button.setAttribute("aria-current", "page");
                else button.removeAttribute("aria-current");
            });
            const scope = new Scope();
            active = { index, scope, item };
            this.pageScope = scope;
            page.scrollTop = 0;
            const previous = this.scope;
            this.scope = scope;
            try {
                item.load(page);
            } catch (error) {
                logger.error(`Failed to load page ${item.label}:`, error);
            } finally {
                this.scope = previous;
            }
            this.pageRun = item.run ?? null;
            options.onSelect?.(index);
        };

        owner.disposers.push(close);
        select(Math.min(Math.max(0, options.initial ?? 0), options.items.length - 1));
        return { column: this.spread.right };
    }
}
