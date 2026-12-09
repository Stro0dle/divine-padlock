/**
 * Full-canvas screens built from DOM widgets.
 *
 * Every screen is a "shell" laid over BC's canvas: a header (mark, title, close button) and a
 * body, optionally split into a side navigation and a scrolling page. Widgets flow inside the
 * shell (`parent`), sized in `em`; the shell's font size follows the canvas, so the layout scales
 * with the window. Widgets can still be pinned to canvas coordinates (`x` / `y`), e.g. over a
 * character drawn on the canvas.
 *
 * A screen owns everything it creates: elements, listeners and timers are recorded in a scope
 * and released on unload (each navigation page gets its own scope, released when leaving it).
 */
import { faCheck, faXmark } from "@fortawesome/free-solid-svg-icons";
import { icon } from "./icons";
import { logger } from "../log";
import { CANVAS_HEIGHT, CANVAS_WIDTH, computeBox, type Anchor, type Placement } from "./layout";
import { ensureStyles } from "./styles";

/* ------------------------------ navigation ------------------------------ */

let current: Screen | null = null;

export function currentScreen(): Screen | null {
    return current;
}

function switchTo(next: Screen | null): void {
    const previous = current;
    current = next;
    if (previous) {
        try {
            previous.unload();
        } catch (error) {
            logger.error("Failed to unload screen", previous, error);
        }
    }
    if (next) {
        try {
            next.load();
        } catch (error) {
            logger.error("Failed to load screen", next, error);
        }
    }
}

/** Opens a screen; leaving it with {@link Screen.exit} returns to the current one. */
export function openScreen(screen: Screen | null): void {
    if (screen) screen.returnTo = current;
    switchTo(screen);
}

/** Closes every screen without running exit handlers. */
export function closeScreens(): void {
    switchTo(null);
}

/* -------------------------------- scopes -------------------------------- */

interface Placed {
    element: HTMLElement
    placement: Placement
    positioned: boolean
}

class Scope {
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

/* --------------------------------- DOM ---------------------------------- */

/** Creates an element; `text` is set as text, never parsed as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

/** Calls `read`, treating a throw as `fallback` (state getters may run before data is ready). */
function safely<T>(read: () => T, fallback: T): T {
    try {
        return read();
    } catch {
        return fallback;
    }
}

/* -------------------------------- widgets ------------------------------- */

export interface Box extends Placement {
    /** Put the widget inside this element (flow layout) instead of pinning it on the canvas. */
    parent?: HTMLElement
    style?: Partial<CSSStyleDeclaration>
    className?: string
}

export interface Tooltip {
    text: string
    side?: "left" | "right" | "top"
}

export interface ButtonOptions extends Box {
    text?: string
    /** Image URL or an SVG element. */
    icon?: string | SVGElement
    variant?: "primary" | "secondary" | "ghost" | "danger"
    tooltip?: Tooltip
    /** Opens this URL in a new tab instead of calling `onClick`. */
    href?: string
    onClick?: () => void
    disabled?: () => boolean
}

export interface TextOptions extends Box {
    text: string
    tone?: "muted" | "small" | "callout" | "warning" | "danger" | "success"
    tag?: "p" | "span" | "div"
    align?: "left" | "center" | "right"
}

export interface InputOptions extends Box {
    value?: string
    placeholder?: string
    multiline?: boolean
    type?: string
    maxLength?: number
    inputMode?: HTMLInputElement["inputMode"]
    /** On commit (blur / Enter). */
    onChange?: (value: string) => void
    /** On every keystroke. */
    onInput?: (value: string) => void
    disabled?: () => boolean
}

export interface ToggleOptions extends Box {
    label: string
    description?: string
    checked: boolean | (() => boolean)
    onChange?: (checked: boolean) => void
    disabled?: () => boolean
}

export interface SegmentedOptions<T> extends Box {
    items: readonly { label: string; value: T }[]
    /** Current value; a function is re-read every frame (the value may change elsewhere). */
    value: T | (() => T)
    onChange?: (value: T) => void
    /** Disabled values cannot be picked; re-evaluated every frame. */
    isDisabled?: (value: T) => boolean
    vertical?: boolean
    /** Shows the choices as a pop-up menu instead of a row of buttons. */
    menu?: boolean
    label?: string
}

export interface SelectOptions extends Box {
    options: { value: string; label: string }[]
    value: string
    onChange?: (value: string) => void
}

export interface SectionOptions extends Box {
    /** Heading above the group; omit for an untitled group. */
    title?: string
    /** Explanation shown in small text under the group. */
    description?: string
    /** Extra nodes shown at the right of the heading (chips, small buttons). */
    aside?: Node[]
}

export interface RowOptions extends Box {
    label: string
    description?: string
}

export interface NavItem {
    label: string
    icon?: SVGElement
    /** Colour of the icon tile (any CSS colour); the accent by default. */
    tint?: string
    /** Builds the page inside `page`. */
    load: (page: HTMLElement) => void
    run?: () => void
    unload?: () => void
}

export interface NavOptions {
    items: NavItem[]
    initial?: number
    /** Called after a page loaded. */
    onSelect?: (index: number) => void
    /** Small text at the bottom of the navigation. */
    note?: string
}

export interface NavHandle {
    /** Column holding the page; append footers here. */
    column: HTMLElement
    select(index: number): void
}

const DISABLED_ATTR = "aria-disabled";

function isDisabledElement(element: Element): boolean {
    return element.getAttribute(DISABLED_ATTR) === "true";
}

/** Apple system colours (dark appearance), for icon tiles. */
export const TINT = {
    bronze: "#d1a94f",
    orange: "#ff9f0a",
    yellow: "#ffd60a",
    green: "#30d158",
    blue: "#0a84ff",
    purple: "#bf5af2",
    red: "#ff453a",
    gray: "#8e8e93"
} as const;

/** Glyph colour that stays legible on a tile of colour `tint`. */
function tileInk(tint: string): string {
    return tint === TINT.yellow ? "#3d3000" : tint === TINT.bronze ? "#2b1d06" : "#fff";
}

/** Font size of the shell, in size units (1 unit = 1% of the canvas' smaller side). */
const SHELL_FONT_SIZE = 2.2;

/* -------------------------------- screen -------------------------------- */

export abstract class Screen {
    /** Shown in the header. */
    public abstract get title(): string;
    /** Smaller line under the title; empty for none. */
    protected get subtitle(): string {
        return "";
    }
    /** Image shown before the title (a data URL); `null` for none. */
    protected get brandImage(): string | null {
        return null;
    }
    /** Screen shown again when this one exits. */
    public returnTo: Screen | null = null;

    /** Body of the shell: build the screen in here. */
    protected body!: HTMLElement;
    private shellElement!: HTMLElement;
    /** Title block; moved into the side navigation when the screen has one. */
    private brandElement!: HTMLElement;

    private root = new Scope();
    /** Scope new widgets / listeners are recorded in (a page's scope while that page loads). */
    private scope = this.root;
    /** Scope of the open navigation page, if any. */
    private pageScope: Scope | null = null;
    private pageRun: (() => void) | null = null;

    protected onLoad?(): void;
    protected onRun?(): void;
    protected onClick?(): void;
    protected onUnload?(): void;
    /** Runs on Escape / the close button, before leaving. */
    protected onExit?(): void;

    /* ---------------------------- lifecycle ---------------------------- */

    public load(): void {
        ensureStyles();
        this.root = new Scope();
        this.scope = this.root;
        this.pageScope = null;
        this.pageRun = null;
        this.buildShell();
        this.listen(window, "resize", () => this.relayout());
        this.onLoad?.();
    }

    /** Called every frame. */
    public run(): void {
        Screen.paintBackdrop();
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
            // Releasing the root also closes the open page (its disposer was registered there).
            this.root.dispose();
            this.scope = this.root;
            this.pageScope = null;
            this.pageRun = null;
        }
    }

    /** Leaves the screen (Escape / close button). */
    public exit(): void {
        this.onExit?.();
        if (current === this) switchTo(this.returnTo);
    }

    /** Opens another screen; exiting it comes back here. */
    protected open(screen: Screen): void {
        openScreen(screen);
    }

    /** Re-applies every pinned widget's position (window resize). */
    public relayout(): void {
        if (typeof MainCanvas === "undefined" || !MainCanvas?.canvas) return;
        const canvas = MainCanvas.canvas.getBoundingClientRect();
        const viewport = { width: window.innerWidth, height: window.innerHeight };
        const scopes = this.pageScope ? [this.root, this.pageScope] : [this.root];
        for (const scope of scopes) {
            for (const { element, placement, positioned } of scope.placed) {
                Object.assign(element.style, computeBox(placement, canvas, viewport, positioned));
            }
        }
    }

    /** Dark backdrop painted on BC's canvas under the shell (what is drawn later shows on top). */
    private static paintBackdrop(): void {
        if (typeof MainCanvas === "undefined" || !MainCanvas) return;
        const ctx = MainCanvas;
        ctx.save();
        // Warm near-black with a faint golden glow from the top, like light falling on the padlock.
        const glow = ctx.createRadialGradient(CANVAS_WIDTH / 2, -CANVAS_HEIGHT * 0.15, 0, CANVAS_WIDTH / 2, -CANVAS_HEIGHT * 0.15, CANVAS_HEIGHT * 1.25);
        glow.addColorStop(0, "#2e2210");
        glow.addColorStop(0.55, "#16100a");
        glow.addColorStop(1, "#0b0805");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.restore();
    }

    private buildShell(): void {
        const shell = this.mount(el("div", "up-shell"), { x: 0, y: 0, width: CANVAS_WIDTH, height: CANVAS_HEIGHT, fontSize: SHELL_FONT_SIZE });
        const header = el("header", "up-shell__header");
        const brand = el("div", "up-brand");
        const texts = el("div", "up-brand__texts");
        const title = el("h1", "up-brand__title", this.title);
        title.title = this.title;
        texts.append(title);
        if (this.subtitle) texts.append(el("p", "up-brand__subtitle", this.subtitle));
        const image = this.brandImage;
        if (image) {
            const mark = el("img", "up-brand__mark");
            mark.src = image;
            mark.alt = "";
            brand.append(mark);
        }
        brand.append(texts);
        this.shellElement = shell;
        this.brandElement = brand;

        const close = el("button", "up-iconbtn");
        close.type = "button";
        close.append(icon(faXmark));
        Screen.tooltip(close, { text: "Back", side: "left" });
        close.addEventListener("click", () => this.exit());
        header.append(brand, close);

        this.body = el("div", "up-shell__body");
        shell.append(header, this.body);
    }

    /* ------------------------- resource tracking ------------------------ */

    /** Adds a listener removed automatically with the current scope. */
    protected listen<K extends keyof WindowEventMap>(target: Window, type: K, listener: (event: WindowEventMap[K]) => void): void;
    protected listen(target: EventTarget, type: string, listener: (event: Event) => void): void;
    protected listen(target: EventTarget, type: string, listener: (event: any) => void): void {
        target.addEventListener(type, listener);
        this.scope.disposers.push(() => target.removeEventListener(type, listener));
    }

    /** Runs `dispose` when the current scope is released. */
    protected onDispose(dispose: () => void): void {
        this.scope.disposers.push(dispose);
    }

    /** Runs `refresh` every frame while the current scope lives. */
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

    /** Records `element` in the current scope and places it (flow child, or pinned on the canvas). */
    protected mount<E extends HTMLElement>(element: E, box: Box): E {
        element.classList.add("up-el");
        if (box.className) element.classList.add(...box.className.split(" ").filter(Boolean));
        if (box.style) Object.assign(element.style, box.style);
        (box.parent ?? document.body).append(element);
        const placed: Placed = { element, placement: box, positioned: !box.parent };
        this.scope.placed.push(placed);
        this.scope.elements.push(element);
        if (typeof MainCanvas !== "undefined" && MainCanvas?.canvas) {
            const canvas = MainCanvas.canvas.getBoundingClientRect();
            Object.assign(element.style, computeBox(box, canvas, { width: window.innerWidth, height: window.innerHeight }, placed.positioned));
        }
        return element;
    }

    protected static tooltip(host: HTMLElement, tooltip: Tooltip | undefined): void {
        if (!tooltip) return;
        host.append(el("span", `up-tooltip up-tooltip--${tooltip.side ?? "left"}`, tooltip.text));
        host.setAttribute("aria-label", tooltip.text);
    }

    /* ------------------------------ widgets ----------------------------- */

    protected button(options: ButtonOptions): HTMLElement {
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
        Screen.tooltip(element, options.tooltip);
        element.addEventListener("click", (event) => {
            if (isDisabledElement(element)) {
                event.preventDefault();
                return;
            }
            if (!options.href) options.onClick?.();
        });
        this.watchDisabled(element, options.disabled);
        return this.mount(element, options);
    }

    protected text(options: TextOptions): HTMLElement {
        const element = el(options.tag ?? "p", `up-text${options.tone ? ` up-text--${options.tone}` : ""}`, options.text);
        if (options.align) element.style.textAlign = options.align;
        return this.mount(element, options);
    }

    protected input(options: InputOptions): HTMLInputElement | HTMLTextAreaElement {
        const element = options.multiline ? el("textarea", "up-input") : el("input", "up-input");
        if (element instanceof HTMLInputElement) {
            element.type = options.type ?? "text";
            if (options.inputMode) element.inputMode = options.inputMode;
        }
        element.value = options.value ?? "";
        if (options.placeholder) element.placeholder = options.placeholder;
        if (options.maxLength !== undefined) element.maxLength = options.maxLength;
        element.spellcheck = false;
        if (options.onInput) element.addEventListener("input", () => options.onInput!(element.value));
        if (options.onChange) element.addEventListener("change", () => options.onChange!(element.value));
        this.watchDisabled(element, options.disabled, (disabled) => {
            element.disabled = disabled;
        });
        return this.mount(element, options);
    }

    /** On / off switch with a label and an optional description. */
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
            element.setAttribute("aria-checked", String(checked));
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

    /** Row of mutually exclusive options; every option stays visible. */
    protected segmented<T>(options: SegmentedOptions<T>): HTMLElement {
        if (options.menu) return this.popup(options);
        const element = el("div", `up-seg${options.vertical ? " up-seg--vertical" : ""}`);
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
        // Availability can depend on other settings: re-evaluated every frame.
        this.scope.refreshers.push(render);
        return this.mount(element, options);
    }

    /** Pop-up menu variant of {@link segmented}. */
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
            // Don't fight the user while the menu is open.
            if (element.selectedIndex !== index && document.activeElement !== element) element.selectedIndex = index;
        };
        render();
        this.scope.refreshers.push(render);
        return this.mount(element, options);
    }

    protected select(options: SelectOptions): HTMLSelectElement {
        const element = el("select", "up-input");
        for (const option of options.options) {
            const node = el("option", "", option.label);
            node.value = option.value;
            element.append(node);
        }
        element.value = options.value;
        element.addEventListener("change", () => options.onChange?.(element.value));
        return this.mount(element, options);
    }

    protected container(options: Box = {}): HTMLDivElement {
        return this.mount(el("div"), options);
    }

    /** Group of rows (heading above, explanation below); returns the group's body to build into. */
    protected section(options: SectionOptions): HTMLElement {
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
        const body = el("div", "up-section__body");
        element.append(body);
        if (options.description) element.append(el("p", "up-section__description", options.description));
        this.mount(element, options);
        return body;
    }

    /** Row with a label on the left; returns the slot on the right to put the control in. */
    protected row(options: RowOptions): HTMLElement {
        const element = el("div", "up-form-row");
        const texts = el("div", "up-form-row__texts");
        texts.append(el("p", "up-form-row__label", options.label));
        if (options.description) texts.append(el("p", "up-form-row__description", options.description));
        const slot = el("div", "up-form-row__control");
        element.append(texts, slot);
        this.mount(element, options);
        return slot;
    }

    /** Title and introduction at the top of a page. */
    protected pageHead(parent: HTMLElement, title: string, text?: string): void {
        const head = this.mount(el("div", "up-page-head"), { parent });
        head.append(el("h2", "up-page-head__title", title));
        if (text) head.append(el("p", "up-page-head__text", text));
    }

    /** Side navigation; each page lives in its own scope, released when leaving it. */
    protected nav(options: NavOptions): NavHandle {
        this.shellElement.classList.add("up-shell--nav");
        this.body.classList.add("up-shell__body--nav");
        // Full-height pane on the left: the screen's title, then the pages.
        const sidebar = this.mount(el("aside", "up-sidebar"), { parent: this.body });
        sidebar.append(this.brandElement);
        const navElement = this.mount(el("nav", "up-nav"), { parent: sidebar });
        const column = this.mount(el("div", "up-column"), { parent: this.body });
        const page = this.mount(el("div", "up-main"), { parent: column });
        const owner = this.scope;
        let active: { item: NavItem; scope: Scope } | null = null;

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
        const buttons = options.items.map((item, index) => {
            const button = el("button", "up-nav__item");
            button.type = "button";
            if (item.icon) {
                const tile = el("span", "up-nav__tile");
                if (item.tint) {
                    tile.style.setProperty("--up-tile", item.tint);
                    tile.style.setProperty("--up-tile-ink", tileInk(item.tint));
                }
                tile.append(item.icon);
                button.append(tile);
            }
            button.append(el("span", "", item.label));
            button.addEventListener("click", () => select(index));
            navElement.append(button);
            return button;
        });
        navElement.append(el("div", "up-nav__spacer"));
        if (options.note) navElement.append(el("p", "up-nav__note", options.note));

        const select = (index: number) => {
            const item = options.items[index];
            if (!item || active?.item === item) return;
            close();
            buttons.forEach((button, i) => {
                if (i === index) button.setAttribute("aria-current", "page");
                else button.removeAttribute("aria-current");
            });
            const scope = new Scope();
            active = { item, scope };
            this.pageScope = scope;
            page.scrollTop = 0;
            // Only what the page creates while loading belongs to it.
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
        return { column, select };
    }
}

/** Check mark icon, for custom check boxes. */
export function checkIcon(): SVGElement {
    return icon(faCheck);
}

export type { Anchor };
