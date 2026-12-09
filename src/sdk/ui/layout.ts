/** Maps BC's virtual 2000×1000 canvas onto the page. Pure, for unit tests. */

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
    /** x / y are ignored. */
    center?: boolean
    /** Size units (1 = 1% of the canvas' smaller side). */
    padding?: number
    /** Size units; defaults to a canvas-scaled size. */
    fontSize?: number
}

export type CssBox = Partial<Record<
    "position" | "left" | "top" | "right" | "bottom" | "width" | "height" | "padding" | "fontSize" | "transform",
    string
>>;

/** Pixels per size unit. */
export function sizeUnit(canvas: Rect): number {
    return Math.min(canvas.width, canvas.height) / 100;
}

/** Scales with the canvas like BC's own text. */
export function defaultFontSize(canvas: Rect): number {
    return canvas.width <= canvas.height * 2 ? canvas.width / 50 : canvas.height / 25;
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** `positioned` is false for children of a container. */
export function computeBox(placement: Placement, canvas: Rect, viewport: Viewport, positioned: boolean): CssBox {
    const scaleX = canvas.width / CANVAS_WIDTH;
    const scaleY = canvas.height / CANVAS_HEIGHT;
    const unit = sizeUnit(canvas);
    const css: CssBox = {};

    if (placement.width !== undefined) css.width = px(placement.width * scaleX);
    if (placement.height !== undefined) css.height = px(placement.height * scaleY);
    if (placement.padding !== undefined) css.padding = px(placement.padding * unit);
    if (placement.fontSize !== undefined) css.fontSize = px(placement.fontSize * unit);
    // Children of containers inherit their font size, so `em` layouts scale with the canvas.
    if (!positioned) return css;
    css.fontSize ??= px(defaultFontSize(canvas));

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
