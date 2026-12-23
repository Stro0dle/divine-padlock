import { faLock } from "@fortawesome/free-solid-svg-icons";
import { canAnimate, el } from "./dom";
import { icon } from "./icons";

export interface Spread {
    book: HTMLElement
    left: HTMLElement
    right: HTMLElement
    ribbon: HTMLElement
    clasp: HTMLButtonElement
}

const TURN_MS = 900;
const OPEN_MS = 1150;
const TURN_EASING = "cubic-bezier(0.35, 0.05, 0.2, 1)";
const SHADE = 0.32;
const RIBBON_SWAY = 6;
const TURNING_CLASS = "up-turning";
const SHUT_CLASS = "up-book--shut";

const NUMERALS: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];

function roman(value: number): string {
    let rest = value;
    let text = "";
    for (const [step, glyph] of NUMERALS) {
        for (; rest >= step; rest -= step) text += glyph;
    }
    return text;
}

export function tocEntry(label: string, index: number, onClick: () => void): HTMLButtonElement {
    const button = el("button", "up-toc__item");
    button.type = "button";
    const numeral = el("em", "", roman(index + 1));
    numeral.setAttribute("aria-hidden", "true");
    button.append(el("span", "up-toc__label", label), el("i", "up-toc__leader"), numeral);
    button.addEventListener("click", onClick);
    return button;
}

export function ornament(): HTMLElement {
    const element = el("div", "up-ornament");
    element.setAttribute("aria-hidden", "true");
    element.append(el("i"));
    return element;
}

function claspElement(): HTMLButtonElement {
    const clasp = el("button", "up-clasp");
    clasp.type = "button";
    const plate = el("span", "up-clasp__plate");
    plate.append(icon(faLock));
    clasp.append(el("span", "up-clasp__strap"), plate);
    return clasp;
}

export function spreadElement(): Spread {
    const book = el("div", "up-book");
    const left = el("aside", "up-book__page up-book__page--left");
    const right = el("div", "up-book__page up-book__page--right");
    const ribbon = el("div", "up-book__ribbon");
    const clasp = claspElement();
    book.append(ribbon, clasp, left, right);
    return { book, left, right, ribbon, clasp };
}

interface Snapshot {
    copy: HTMLElement
    restoreScroll: () => void
}

function snapshot(page: HTMLElement): Snapshot {
    const copy = page.cloneNode(true) as HTMLElement;
    copy.setAttribute("inert", "");
    copy.setAttribute("aria-hidden", "true");
    const fields = page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select");
    const copies = copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select");
    fields.forEach((field, index) => {
        copies[index].value = field.value;
    });
    const nodes = [page, ...page.querySelectorAll<HTMLElement>("*")];
    const scrolled = nodes.flatMap((node, index) => (node.scrollTop > 0 ? [[index, node.scrollTop] as const] : []));
    const restoreScroll = () => {
        const copied = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
        for (const [index, top] of scrolled) copied[index].scrollTop = top;
    };
    return { copy, restoreScroll };
}

function face(side: "front" | "back", ...content: HTMLElement[]): { element: HTMLElement; shade: HTMLElement } {
    const element = el("div", `up-turn__face up-turn__face--${side}`);
    const shade = el("div", "up-turn__shade");
    element.append(...content, shade);
    return { element, shade };
}

function coverElement(image: string | null, title: string): HTMLElement {
    const cover = el("div", "up-cover");
    if (image) {
        const mark = el("img", "up-cover__mark");
        mark.src = image;
        mark.alt = "";
        cover.append(mark);
    }
    cover.append(el("p", "up-cover__title", title), ornament());
    return cover;
}

type Side = "left" | "right";

function layer(className: string, content: HTMLElement): HTMLElement {
    const element = el("div", className);
    element.append(content);
    return element;
}

function ribbonSway(forward: boolean): Keyframe[] {
    const lean = forward ? RIBBON_SWAY : -RIBBON_SWAY;
    return [{ transform: "rotate(0deg)" }, { transform: `rotate(${lean}deg)`, offset: 0.45 }, { transform: `rotate(${-lean / 3}deg)`, offset: 0.8 }, { transform: "rotate(0deg)" }];
}

function play(spread: Spread, forward: boolean, duration: number, layers: HTMLElement[], animations: Animation[]): () => void {
    animations.push(spread.ribbon.animate(ribbonSway(forward), { duration, easing: "ease-in-out" }));
    document.documentElement.classList.add(TURNING_CLASS);
    let done = false;
    const stop = () => {
        if (done) return;
        done = true;
        for (const animation of animations) animation.cancel();
        for (const element of layers) element.remove();
        document.documentElement.classList.remove(TURNING_CLASS);
    };
    animations[0].onfinish = stop;
    return stop;
}

function shadowLine(className: string): { track: HTMLElement; line: HTMLElement } {
    const track = el("div", "up-fold__track");
    const line = el("div", className);
    track.append(line);
    return { track, line };
}

function foldFrames(forward: boolean): Record<"front" | "flap" | "crease" | "edge" | "shade", Keyframe[]> {
    const inset = (amount: number) => (forward ? `inset(0 ${amount}% 0 0)` : `inset(0 0 0 ${amount}%)`);
    const slide = (from: number, to: number) => [{ transform: `translateX(${from}%)` }, { transform: `translateX(${to}%)` }];
    const way = forward ? 1 : -1;
    return {
        front: [{ clipPath: inset(0) }, { clipPath: inset(100) }],
        flap: [{ transform: `translateX(${200 * way}%)`, clipPath: inset(100) }, { transform: "translateX(0%)", clipPath: inset(0) }],
        crease: forward ? slide(100, 0) : slide(0, 100),
        edge: forward ? slide(200, 0) : slide(0, 200),
        shade: forward ? slide(0, 100) : slide(100, 0)
    };
}

const SHADOW_FADE: Keyframe[] = [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }];

function fold(spread: Spread, forward: boolean, still: HTMLElement, front: HTMLElement, back: HTMLElement): () => void {
    const [landing, lifting]: Side[] = forward ? ["left", "right"] : ["right", "left"];
    const crease = shadowLine("up-fold__crease");
    const edge = shadowLine("up-fold__edge");
    const shade = shadowLine("up-fold__shade");
    const turning = layer(`up-fold__front up-turn--${lifting}`, front);
    const flap = layer(`up-fold__flap up-turn--${landing}`, back);
    flap.append(shade.track);
    const sheet = el("div", "up-fold");
    sheet.append(layer(`up-turn__still up-turn--${landing}`, still), layer(`up-fold__creases up-turn--${lifting}`, crease.track),
        turning, layer("up-fold__edges", edge.track), flap);
    spread.book.append(sheet);

    const frames = foldFrames(forward);
    const timing = { duration: TURN_MS, easing: TURN_EASING };
    return play(spread, forward, TURN_MS, [sheet], [
        turning.animate(frames.front, timing),
        flap.animate(frames.flap, timing),
        crease.track.animate(frames.crease, timing),
        edge.track.animate(frames.edge, timing),
        shade.track.animate(frames.shade, timing),
        ...[crease, edge, shade].map(({ line }) => line.animate(SHADOW_FADE, timing))
    ]);
}

export function turnPage(spread: Spread, forward: boolean, swap: () => void): () => void {
    if (!canAnimate()) {
        swap();
        return () => {};
    }
    const oldLeft = snapshot(spread.left);
    const oldRight = snapshot(spread.right);
    swap();
    const [still, turning] = forward ? [oldLeft, oldRight] : [oldRight, oldLeft];
    const facing = snapshot(forward ? spread.left : spread.right);
    const stop = fold(spread, forward, still.copy, turning.copy, facing.copy);
    for (const page of [still, turning, facing]) page.restoreScroll();
    return stop;
}

const GROUND_STEPS = 12;

function groundFrames(): Keyframe[] {
    return Array.from({ length: GROUND_STEPS + 1 }, (_, step) => {
        const offset = step / GROUND_STEPS;
        const reach = Math.max(0, -Math.cos(Math.PI * offset)).toFixed(3);
        return { offset, transform: `scaleX(${reach})`, opacity: reach };
    });
}

function turnCover(spread: Spread, image: string | null, title: string, opening: boolean): { stop: () => void; cover: Animation } {
    const facing = snapshot(spread.left);
    const ground = el("div", "up-turn__ground");
    const cast = el("div", "up-turn__cast up-turn--right");
    const leaf = el("div", "up-turn__leaf up-turn--right");
    const front = face("front", coverElement(image, title));
    const back = face("back", el("div", "up-turn__board"), facing.copy);
    leaf.append(front.element, back.element);
    spread.book.append(ground, cast, leaf);
    spread.book.classList.add(SHUT_CLASS);
    facing.restoreScroll();

    const timing: KeyframeAnimationOptions = { duration: OPEN_MS, easing: TURN_EASING, direction: opening ? "normal" : "reverse" };
    const cover = leaf.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }], timing);
    const stopCover = play(spread, opening, OPEN_MS, [ground, cast, leaf], [
        cover,
        front.shade.animate([{ opacity: 0 }, { opacity: SHADE }], timing),
        back.shade.animate([{ opacity: SHADE }, { opacity: 0 }], timing),
        cast.animate([{ opacity: SHADE }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], timing),
        ground.animate(groundFrames(), timing)
    ]);
    const stop = () => {
        stopCover();
        spread.book.classList.remove(SHUT_CLASS);
    };
    cover.onfinish = stop;
    return { stop, cover };
}

export function openBook(spread: Spread, image: string | null, title: string): () => void {
    if (!canAnimate()) return () => {};
    return turnCover(spread, image, title, true).stop;
}

export function closeBook(spread: Spread, image: string | null, title: string, onClosed: () => void): () => void {
    if (!canAnimate()) {
        onClosed();
        return () => {};
    }
    const { stop, cover } = turnCover(spread, image, title, false);
    cover.onfinish = onClosed;
    return stop;
}
