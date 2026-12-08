/**
 * Screens drawn over BC's canvas with DOM widgets.
 *
 * A screen owns everything it creates: elements, listeners and timers are recorded in a scope
 * and released on unload (tabs get their own scope, released when switching tab). Widgets are
 * positioned in BC's 2000×1000 canvas coordinates and follow the canvas on resize.
 */
import { logger } from "../log";
import { computeBox, stepIndex, type Anchor, type Placement } from "./layout";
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

/* -------------------------------- widgets ------------------------------- */

export interface Box extends Placement {
    /** Put the widget inside this element (flow layout) instead of on the canvas. */
    parent?: HTMLElement
    style?: Partial<CSSStyleDeclaration>
    className?: string
}

export interface Tooltip {
    text: string
    side?: "left" | "right"
}

export interface ButtonOptions extends Box {
    text?: string
    /** Image URL (e.g. "Icons/Trash.png") or an SVG element. */
    icon?: string | SVGElement
    variant?: "outlined" | "filled"
    tooltip?: Tooltip
    /** Opens this URL in a new tab instead of calling `onClick`. */
    href?: string
    onClick?: () => void
    disabled?: () => boolean
}

export interface TextOptions extends Box {
    text: string
    color?: string
    align?: "left" | "center" | "right"
    /** Light panel with an accent edge. */
    panel?: boolean
    bordered?: boolean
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

export interface CheckboxOptions extends Box {
    label: string
    checked: boolean
    onChange?: (checked: boolean) => void
    disabled?: () => boolean
    tooltip?: Tooltip
}

export interface StepperOptions<T> extends Box {
    items: { label: string; value: T }[]
    index: number
    onChange?: (value: T) => void
    /** Disabled values are skipped. */
    isDisabled?: (value: T) => boolean
}

export interface SelectOptions extends Box {
    options: { value: string; label: string }[]
    value: string
    onChange?: (value: string) => void
}

export interface Tab {
    label: string
    load?: () => void
    run?: () => void
    unload?: () => void
}

export interface TabsOptions extends Box {
    tabs: Tab[]
    initial?: number
}

export interface ContainerOptions extends Box {
    scroll?: "x" | "y" | "both"
}

export interface CardOptions extends Box {
    label: string
    value: string
    icon?: SVGElement
    /** Types the value in, one character at a time. */
    typewriter?: boolean
}

export interface ArrowOptions {
    points: { x: number; y: number }[]
    color?: string
    lineWidth?: number
}

const DISABLED = "up-disabled";

function isDisabledElement(element: Element): boolean {
    return element.getAttribute("aria-disabled") === "true";
}

/* -------------------------------- screen -------------------------------- */

export abstract class Screen {
    /** Shown at the top-left; empty for none. */
    public abstract get title(): string;

    /** Screen shown again when this one exits. */
    public returnTo: Screen | null = null;

    private root = new Scope();
    /** Scope new widgets / listeners are recorded in (a tab's scope while that tab loads). */
    private scope = this.root;
    /** Scope of the open tab, if any. */
    private tabScope: Scope | null = null;
    private tabRun: (() => void) | null = null;

    protected onLoad?(): void;
    protected onRun?(): void;
    protected onClick?(): void;
    protected onUnload?(): void;
    /** Runs on Escape / the back button, before leaving. */
    protected onExit?(): void;

    /* ---------------------------- lifecycle ---------------------------- */

    public load(): void {
        ensureStyles();
        this.root = new Scope();
        this.scope = this.root;
        this.tabScope = null;
        this.tabRun = null;
        this.button({
            x: 1815, y: 75, width: 90, height: 90,
            icon: "Icons/Exit.png",
            tooltip: { text: "Back", side: "left" },
            onClick: () => this.exit()
        });
        if (this.title) this.text({ text: this.title, x: 100, y: 60, fontSize: 6, className: "up-title" });
        this.listen(window, "resize", () => this.relayout());
        this.onLoad?.();
    }

    /** Called every frame. */
    public run(): void {
        for (const refresh of this.root.refreshers) refresh();
        if (this.tabScope) for (const refresh of this.tabScope.refreshers) refresh();
        this.onRun?.();
        this.tabRun?.();
    }

    public click(): void {
        this.onClick?.();
    }

    public unload(): void {
        try {
            this.onUnload?.();
        } finally {
            // Releasing the root also closes the open tab (its disposer was registered there).
            this.root.dispose();
            this.scope = this.root;
            this.tabScope = null;
            this.tabRun = null;
        }
    }

    /** Leaves the screen (Escape / back button). */
    public exit(): void {
        this.onExit?.();
        if (current === this) switchTo(this.returnTo);
    }

    /** Opens another screen; exiting it comes back here. */
    protected open(screen: Screen): void {
        openScreen(screen);
    }

    /** Re-applies every widget's position (window resize). */
    public relayout(): void {
        if (typeof MainCanvas === "undefined" || !MainCanvas?.canvas) return;
        const canvas = MainCanvas.canvas.getBoundingClientRect();
        const viewport = { width: window.innerWidth, height: window.innerHeight };
        const scopes = this.tabScope ? [this.root, this.tabScope] : [this.root];
        for (const scope of scopes) {
            for (const { element, placement, positioned } of scope.placed) {
                Object.assign(element.style, computeBox(placement, canvas, viewport, positioned));
            }
        }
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

    private watchDisabled(element: HTMLElement, disabled: (() => boolean) | undefined, apply?: (disabled: boolean) => void): void {
        if (!disabled) return;
        let last: boolean | null = null;
        const refresh = () => {
            let value: boolean;
            try {
                value = !!disabled();
            } catch {
                value = true;
            }
            if (value === last) return;
            last = value;
            element.classList.toggle(DISABLED, value);
            element.setAttribute("aria-disabled", String(value));
            apply?.(value);
        };
        refresh();
        this.scope.refreshers.push(refresh);
    }

    private mount<E extends HTMLElement>(element: E, box: Box): E {
        element.classList.add("up-el");
        if (box.className) element.classList.add(...box.className.split(" "));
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

    private static tooltip(host: HTMLElement, tooltip: Tooltip | undefined): void {
        if (!tooltip) return;
        const tip = document.createElement("span");
        tip.className = `up-tooltip up-tooltip--${tooltip.side ?? "left"}`;
        tip.textContent = tooltip.text;
        host.append(tip);
        host.setAttribute("aria-label", tooltip.text);
    }

    /* ------------------------------ widgets ----------------------------- */

    protected button(options: ButtonOptions): HTMLElement {
        const element = document.createElement(options.href ? "a" : "button") as HTMLAnchorElement | HTMLButtonElement;
        element.className = `up-button${options.variant === "filled" ? " up-button--filled" : ""}`;
        if (element instanceof HTMLButtonElement) element.type = "button";
        else {
            element.href = options.href!;
            element.target = "_blank";
            element.rel = "noopener noreferrer";
        }
        if (options.icon) {
            const icon = document.createElement("span");
            icon.className = "up-button__icon";
            if (typeof options.icon === "string") {
                const img = document.createElement("img");
                img.src = options.icon;
                img.alt = "";
                icon.append(img);
            } else {
                icon.append(options.icon);
            }
            element.append(icon);
            if (!options.text) element.classList.add("up-button--icon-only");
        }
        if (options.text) {
            const label = document.createElement("span");
            label.className = "up-button__label";
            label.textContent = options.text;
            element.append(label);
        }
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

    protected text(options: TextOptions): HTMLParagraphElement {
        const element = document.createElement("p");
        element.className = "up-text";
        if (options.panel) element.classList.add("up-text--panel");
        if (options.bordered) element.classList.add("up-text--bordered");
        if (options.color) element.style.color = options.color;
        if (options.align) element.style.textAlign = options.align;
        element.textContent = options.text;
        return this.mount(element, options);
    }

    protected input(options: InputOptions): HTMLInputElement | HTMLTextAreaElement {
        const element = options.multiline ? document.createElement("textarea") : document.createElement("input");
        element.className = "up-input";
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

    protected checkbox(options: CheckboxOptions): HTMLElement {
        const element = document.createElement("div");
        element.className = "up-checkbox";
        element.setAttribute("role", "checkbox");
        element.tabIndex = 0;
        const box = document.createElement("span");
        box.className = "up-checkbox__box";
        const label = document.createElement("span");
        label.textContent = options.label;
        element.append(box, label);
        Screen.tooltip(element, options.tooltip);

        let checked = options.checked;
        const render = () => {
            element.classList.toggle("up-checkbox--checked", checked);
            element.setAttribute("aria-checked", String(checked));
        };
        const toggle = () => {
            if (isDisabledElement(element)) return;
            checked = !checked;
            render();
            options.onChange?.(checked);
        };
        element.addEventListener("click", toggle);
        element.addEventListener("keydown", (event) => {
            if (event.key !== " " && event.key !== "Enter") return;
            event.preventDefault();
            toggle();
        });
        render();
        this.watchDisabled(element, options.disabled);
        return this.mount(element, options);
    }

    protected stepper<T>(options: StepperOptions<T>): HTMLElement {
        const { items } = options;
        const element = document.createElement("div");
        element.className = "up-stepper";
        const back = document.createElement("button");
        back.type = "button";
        back.className = "up-stepper__arrow up-stepper__arrow--back";
        back.setAttribute("aria-label", "Previous");
        const next = document.createElement("button");
        next.type = "button";
        next.className = "up-stepper__arrow up-stepper__arrow--next";
        next.setAttribute("aria-label", "Next");
        const label = document.createElement("span");
        label.className = "up-stepper__label";
        element.append(back, label, next);

        let index = Math.min(Math.max(0, options.index), Math.max(0, items.length - 1));
        const disabledAt = (i: number) => {
            try {
                return !!options.isDisabled?.(items[i].value);
            } catch {
                return true;
            }
        };
        const render = () => {
            label.textContent = items[index]?.label ?? "";
            back.disabled = stepIndex(items.length, index, -1, disabledAt) === index;
            next.disabled = stepIndex(items.length, index, 1, disabledAt) === index;
        };
        const move = (direction: 1 | -1) => {
            const target = stepIndex(items.length, index, direction, disabledAt);
            if (target === index) return;
            index = target;
            render();
            options.onChange?.(items[index].value);
        };
        back.addEventListener("click", () => move(-1));
        next.addEventListener("click", () => move(1));
        render();
        // Availability can depend on other settings: re-evaluated every frame.
        this.scope.refreshers.push(render);
        return this.mount(element, options);
    }

    protected select(options: SelectOptions): HTMLSelectElement {
        const element = document.createElement("select");
        element.className = "up-input";
        for (const option of options.options) {
            const node = document.createElement("option");
            node.value = option.value;
            node.textContent = option.label;
            element.append(node);
        }
        element.value = options.value;
        element.addEventListener("change", () => options.onChange?.(element.value));
        return this.mount(element, options);
    }

    protected container(options: ContainerOptions = {}): HTMLDivElement {
        const element = document.createElement("div");
        element.className = "up-container";
        if (options.scroll) element.classList.add(`up-container--scroll-${options.scroll}`);
        return this.mount(element, options);
    }

    protected card(options: CardOptions): HTMLElement {
        const element = document.createElement("div");
        element.className = "up-card";
        const texts = document.createElement("div");
        const label = document.createElement("p");
        label.className = "up-card__label";
        label.textContent = options.label;
        const value = document.createElement("p");
        value.className = "up-card__value";
        texts.append(label, value);
        element.append(texts);
        if (options.icon) {
            options.icon.classList.add("up-card__icon");
            element.append(options.icon);
        }
        const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        if (options.typewriter && !reduceMotion) {
            let shown = 0;
            const timer = setInterval(() => {
                shown++;
                value.textContent = options.value.slice(0, shown);
                if (shown >= options.value.length) clearInterval(timer);
            }, Math.max(20, 850 / Math.max(1, options.value.length)));
            this.onDispose(() => clearInterval(timer));
        } else {
            value.textContent = options.value;
        }
        return this.mount(element, options);
    }

    /** Tab bar; each tab's widgets live in their own scope, released when switching. */
    protected tabs(options: TabsOptions): HTMLElement {
        const element = document.createElement("div");
        element.className = "up-tabs";
        element.setAttribute("role", "tablist");
        const owner = this.scope;
        let active: { tab: Tab; scope: Scope } | null = null;

        const close = () => {
            if (!active) return;
            const { tab, scope } = active;
            active = null;
            this.tabRun = null;
            this.tabScope = null;
            try {
                tab.unload?.();
            } finally {
                scope.dispose();
            }
        };
        const buttons = options.tabs.map((tab, index) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "up-tabs__tab";
            button.setAttribute("role", "tab");
            button.textContent = tab.label;
            button.addEventListener("click", () => select(index));
            element.append(button);
            return button;
        });
        const select = (index: number) => {
            const tab = options.tabs[index];
            if (!tab || active?.tab === tab) return;
            close();
            buttons.forEach((button, i) => button.setAttribute("aria-selected", String(i === index)));
            const scope = new Scope();
            active = { tab, scope };
            this.tabScope = scope;
            // Only what the tab creates while loading belongs to it.
            const previous = this.scope;
            this.scope = scope;
            try {
                tab.load?.();
            } catch (error) {
                logger.error(`Failed to load tab ${tab.label}:`, error);
            } finally {
                this.scope = previous;
            }
            this.tabRun = tab.run ?? null;
        };

        owner.disposers.push(close);
        this.mount(element, options);
        select(options.initial ?? 0);
        return element;
    }

    /** Draws a polyline with dots at both ends on BC's canvas (call from `onRun`). */
    protected drawArrow({ points, color = "#1f2937", lineWidth = 2 }: ArrowOptions): void {
        if (points.length < 2) return;
        const ctx = MainCanvas?.canvas?.getContext("2d");
        if (!ctx) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.stroke();
        for (const point of [points[0], points[points.length - 1]]) {
            ctx.beginPath();
            ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}

export type { Anchor };
