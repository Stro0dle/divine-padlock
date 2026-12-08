/**
 * Maps BC's virtual 2000×1000 canvas coordinates onto the page. Pure: the canvas rectangle and
 * viewport are passed in, so this is unit-tested without a browser.
 */

export const CANVAS_WIDTH = 2000;
export const CANVAS_HEIGHT = 1000;

export type Anchor = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface Rect {
    left: number
    top: number
    width: number
    height: number
}

export interface Viewport {
    width: number
    height: number
}

export interface Placement {
    x?: number
    y?: number
    width?: number
    height?: number
    anchor?: Anchor
    /** Center the element on the canvas (x / y are ignored). */
    center?: boolean
    /** Padding in size units (1 unit = 1% of the canvas' smaller side). */
    padding?: number
    /** Font size in size units; omitted = default for the canvas size. */
    fontSize?: number
}

export type CssBox = Partial<Record<
    "position" | "left" | "top" | "right" | "bottom" | "width" | "height" | "padding" | "fontSize" | "transform",
    string
>>;

/** 1 size unit in pixels. */
export function sizeUnit(canvas: Rect): number {
    return Math.min(canvas.width, canvas.height) / 100;
}

/** Default font size: scales with the canvas like BC's own text. */
export function defaultFontSize(canvas: Rect): number {
    return canvas.width <= canvas.height * 2 ? canvas.width / 50 : canvas.height / 25;
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** CSS for an element placed on the canvas. `positioned` = false for children of a container. */
export function computeBox(placement: Placement, canvas: Rect, viewport: Viewport, positioned: boolean): CssBox {
    const scaleX = canvas.width / CANVAS_WIDTH;
    const scaleY = canvas.height / CANVAS_HEIGHT;
    const unit = sizeUnit(canvas);
    const css: CssBox = {};

    if (placement.width !== undefined) css.width = px(placement.width * scaleX);
    if (placement.height !== undefined) css.height = px(placement.height * scaleY);
    if (placement.padding !== undefined) css.padding = px(placement.padding * unit);
    css.fontSize = px(placement.fontSize !== undefined ? placement.fontSize * unit : defaultFontSize(canvas));

    if (!positioned) return css;

    if (placement.center) {
        css.position = "fixed";
        css.left = px(canvas.left + canvas.width / 2);
        css.top = px(canvas.top + canvas.height / 2);
        css.transform = "translate(-50%, -50%)";
        return css;
    }
    if (placement.x === undefined || placement.y === undefined) return css;

    const anchor = placement.anchor ?? "top-left";
    const fromRight = anchor.endsWith("right");
    const fromBottom = anchor.startsWith("bottom");
    css.position = "fixed";
    if (fromRight) css.right = px(viewport.width - (canvas.left + canvas.width) + placement.x * scaleX);
    else css.left = px(canvas.left + placement.x * scaleX);
    if (fromBottom) css.bottom = px(viewport.height - (canvas.top + canvas.height) + placement.y * scaleY);
    else css.top = px(canvas.top + placement.y * scaleY);
    return css;
}

/**
 * Next index when stepping through a list in `direction`, skipping disabled entries.
 * Returns the current index when nothing selectable lies that way.
 */
export function stepIndex(length: number, index: number, direction: 1 | -1, isDisabled: (index: number) => boolean): number {
    for (let i = index + direction; i >= 0 && i < length; i += direction) {
        if (!isDisabled(i)) return i;
    }
    return index;
}
