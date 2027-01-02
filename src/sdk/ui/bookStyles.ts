const edge = (tone: number) => `color-mix(in srgb, var(--up-paper) ${tone}%, var(--up-ink))`;

const stack = (side: 1 | -1) => [1, 2, 3, 4, 5]
    .map((step) => `${(side * step * 0.06).toFixed(2)}em ${(step * 0.09).toFixed(2)}em 0 ${edge(step % 2 ? 86 : 95)}`)
    .join(", ");

const svg = (viewBox: number, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${viewBox} ${viewBox}'>${body}</svg>`)}")`;

const tile = (size: number, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${body}</svg>`)}")`;

const grain = (frequency: string, relief: number) => `<filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>`
    + `<feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='3' seed='3' stitchTiles='stitch'/>`
    + `<feDiffuseLighting surfaceScale='${relief}' lighting-color='#fff'><feDistantLight azimuth='235' elevation='60'/></feDiffuseLighting></filter><rect width='100%' height='100%' filter='url(#g)'/>`;

const LEATHER = tile(200, grain("0.24", 1.2));

const slant = (depth: number) => `${(depth * 0.27).toFixed(2)}em ${depth.toFixed(2)}em`;

const BOARD_EDGE = `${slant(0.3)} 0 var(--up-leather)`;

const THICKNESS = [
    BOARD_EDGE,
    ...[0.44, 0.56, 0.68, 0.8, 0.92, 1.04].map((depth, step) => `${slant(depth)} 0 ${edge(step ? 82 + (step % 2) * 8 : 58)}`),
    `${slant(1.4)} 0 var(--up-leather)`
].join(", ");

const CORNERS = [["left top", 0], ["right top", 90], ["right bottom", 180], ["left bottom", 270]] as const;

const corners = (size: string, inset: string, body: string, viewBox: number) => CORNERS
    .map(([place, turn]) => {
        const [x, y] = place.split(" ");
        return `${svg(viewBox, `<g transform='rotate(${turn} ${viewBox / 2} ${viewBox / 2})'>${body}</g>`)} ${x} ${inset} ${y} ${inset} / ${size} no-repeat`;
    })
    .join(", ");

const windowHole = (left: string) => `polygon(evenodd, ${left} -5em, calc(100% + 5em) -5em, calc(100% + 5em) calc(100% + 5em), ${left} calc(100% + 5em), ${left} -5em, `
    + "50% 0.6em, calc(100% - 0.85em) 0.6em, calc(100% - 0.85em) calc(100% - 1.05em), 50% calc(100% - 1.05em), 50% 0.6em)";

const FLEURON ="<path d='M2 18Q2 2 18 2' fill='none' stroke='#b08a3e' stroke-width='1'/><path d='M7.5 4.5L10.5 7.5L7.5 10.5L4.5 7.5Z' fill='#b08a3e'/>";

export const BOOK_CSS = `
.up-book {
    --up-gutter-left: inset -1px 0 0 color-mix(in srgb, var(--up-ink) 20%, transparent), inset -1.15em 0 1.15em -1.15em color-mix(in srgb, var(--up-ink) 24%, transparent);
    --up-gutter-right: inset 1.15em 0 1.15em -1.15em color-mix(in srgb, var(--up-ink) 24%, transparent);
    --up-bevel: inset 0 1px 0 color-mix(in srgb, var(--up-paper) 16%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--up-ink) 50%, transparent);
    --up-ground: 0 1.3em 2.6em color-mix(in srgb, var(--up-ink) 40%, transparent), 0 0.3em 0.7em color-mix(in srgb, var(--up-ink) 30%, transparent);
    position: absolute; left: 5.7%; top: 5.2%; width: 88.6%; height: 88.8%;
    display: flex;
}
.up-book::before, .up-book::after { content: ""; position: absolute; z-index: 0; pointer-events: none; }
.up-book::before {
    inset: -0.6em -0.85em -1.05em; border-radius: 0.6em; background: ${LEATHER} var(--up-cover); background-blend-mode: multiply; box-shadow: var(--up-bevel), ${BOARD_EDGE}, var(--up-ground);
}
.up-book::after {
    left: 50%; top: -0.6em; bottom: -1.05em; width: 1.5em; transform: translateX(-50%);
    background: ${LEATHER} var(--up-leather); background-blend-mode: multiply; border-radius: 0.3em;
    box-shadow: inset 0.4em 0 0.4em -0.2em color-mix(in srgb, var(--up-ink) 60%, transparent), inset -0.4em 0 0.4em -0.2em color-mix(in srgb, var(--up-ink) 60%, transparent), ${BOARD_EDGE};
}

.up-book__ribbon {
    position: absolute; z-index: 0; left: calc(50% + 2.2em); top: 100%; width: 1.05em; height: 2.5em; pointer-events: none;
    background: var(--up-rubric); box-shadow: inset 0.32em 0 0 color-mix(in srgb, var(--up-rubric) 78%, #000);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 68%, 0 100%); transform-origin: 50% 0;
}
.up-clasp {
    position: absolute; z-index: 0; left: 100%; top: 50%; width: 4.2em; height: 4em; margin-top: -2em;
    padding: 0; border: 0; background: none; font: inherit; font-size: 0.87em; cursor: pointer; transition: transform 160ms var(--up-ease-out);
}
.up-clasp__strap {
    position: absolute; left: 0; right: 1.4em; top: 0.85em; bottom: 0.85em; border-radius: 0 0.35em 0.35em 0;
    background: ${LEATHER} var(--up-leather); background-blend-mode: multiply; box-shadow: 0 0.2em 0.45em color-mix(in srgb, var(--up-ink) 35%, transparent);
    outline: 1px dashed color-mix(in srgb, var(--up-gold-leaf) 70%, transparent); outline-offset: -0.32em;
}
.up-clasp__plate {
    position: absolute; right: 0; top: 0; bottom: 0; width: 2.7em; display: flex; align-items: center; justify-content: center;
    border-radius: 0.5em; background: var(--up-gold); color: var(--up-gold-deep);
    box-shadow: inset 0 0 0 1px var(--up-gold-deep), inset 0 0 0 0.24em var(--up-gold), inset 0 0 0 calc(0.24em + 1px) color-mix(in srgb, var(--up-gold-deep) 55%, transparent),
        0 0.25em 0.6em color-mix(in srgb, var(--up-ink) 40%, transparent);
    transition: background-color 160ms ease;
}
.up-clasp__plate svg { width: 1.25em; height: 1.25em; }
.up-clasp:active { transform: translateX(-0.25em); }
.up-clasp:focus-visible { outline: none; }
.up-clasp:focus-visible .up-clasp__plate { outline: 2px solid var(--up-rubric); outline-offset: 2px; }

.up-book__page { position: relative; z-index: 1; flex: 0 0 50%; min-width: 0; display: flex; flex-direction: column; background: var(--up-paper); }
.up-book__page::before, .up-book__page::after { content: ""; position: absolute; pointer-events: none; border: 1px solid var(--up-gold-leaf); }
.up-book__page::before { inset: 1.3em; }
.up-book__page::after { inset: 1.62em; border-color: color-mix(in srgb, var(--up-gold-leaf) 45%, transparent); background: ${corners("1.25em", "0.3em", FLEURON, 20)}; }
.up-book__page--left { padding: 3.25em 3.64em 2.9em; border-radius: 0.39em 0 0 0.39em; box-shadow: var(--up-gutter-left), ${stack(-1)}; }
.up-book__page--right { padding: 3.1em 3.3em 2.9em 3.64em; border-radius: 0 0.39em 0.39em 0; box-shadow: var(--up-gutter-right), ${stack(1)}; }
.up-book__page--window { background: transparent; }
.up-book:has(> .up-book__page--window)::before { clip-path: ${windowHole("-5em")}; }
.up-book--shut:has(> .up-book__page--window)::before { clip-path: ${windowHole("50%")}; }
.up-book:has(> .up-book__page--window)::after { clip-path: inset(-5em 50% -5em -5em); }

.up-book__contents { display: contents; }
.up-book__head { flex-shrink: 0; margin-bottom: 1.45em; }
.up-toc { flex: 0 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; margin: auto -1.4em 0 0; padding-right: 1.4em; }
.up-toc__item {
    display: flex; align-items: baseline; gap: 0.52em; width: 100%; padding: 0.45em 0; border: 0; background: none;
    color: var(--up-text); font: inherit; font-size: 0.97em; text-align: left; cursor: pointer; transition: color 150ms ease;
}
.up-toc__label { min-width: 0; overflow-wrap: anywhere; }
.up-toc__leader { flex: 1; min-width: 1em; border-bottom: 1px dotted color-mix(in srgb, var(--up-ink) 40%, transparent); transform: translateY(-0.26em); }
.up-toc__item em { font-style: normal; font-family: var(--up-display-font); color: var(--up-gold-deep); min-width: 1.45em; text-align: right; }
.up-toc__item[aria-current="page"] { color: var(--up-rubric); font-weight: 600; }
.up-toc__item[aria-current="page"] .up-toc__leader { border-color: color-mix(in srgb, var(--up-rubric) 50%, transparent); }
.up-toc__item[aria-current="page"] em { color: var(--up-rubric); }
.up-book__foot { display: flex; justify-content: space-between; gap: 1em; padding-top: 0.8em; font-size: 0.78em; color: var(--up-dim); }
.up-book__foot:empty { display: none; }
.up-book__subtitle { margin-left: auto; text-align: right; overflow-wrap: anywhere; }

.up-turn__still, .up-turn__leaf { position: absolute; top: 0; bottom: 0; width: 50%; pointer-events: none; }
.up-turn__still { z-index: 2; }
.up-turn__leaf { z-index: 3; transform-style: preserve-3d; }
.up-turn--left { left: 0; transform-origin: right center; }
.up-turn--right { left: 50%; transform-origin: left center; }
.up-turn__face { position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
.up-turn__face--back { transform: rotateY(180deg); }
:is(.up-turn__face, .up-turn__still, .up-fold__front, .up-fold__flap) > .up-book__page { position: absolute; inset: 0; background: var(--up-paper); }
.up-fold { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
.up-fold > .up-turn__still { z-index: 1; }
.up-fold__front, .up-fold__flap, .up-fold__creases { position: absolute; top: 0; bottom: 0; width: 50%; }
.up-fold__creases { z-index: 1; overflow: hidden; }
.up-fold__front { z-index: 2; }
.up-fold__edges { position: absolute; inset: 0; z-index: 3; }
.up-fold__flap { z-index: 4; }
.up-fold__track, .up-fold__crease, .up-fold__edge, .up-fold__shade { position: absolute; top: 0; bottom: 0; left: 0; }
.up-fold__track { width: 100%; }
.up-fold__edges > .up-fold__track { width: 50%; }
.up-fold__crease { box-shadow: 0 0 2.2em 0.7em color-mix(in srgb, var(--up-ink) 38%, transparent); }
.up-fold__edge { box-shadow: 0 0 1.3em 0.25em color-mix(in srgb, var(--up-ink) 30%, transparent); }
.up-fold__shade { box-shadow: 0 0 3em 1.2em color-mix(in srgb, var(--up-ink) 30%, transparent); }
.up-turn__cast { position: absolute; top: 0; bottom: 0; width: 50%; z-index: 2; background: var(--up-ink); opacity: 0; pointer-events: none; }
.up-cover {
    position: absolute; inset: -0.6em -0.85em -1.05em 0; border-radius: 0 0.6em 0.6em 0;
    background: ${LEATHER} var(--up-cover); background-blend-mode: multiply;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.2em; padding-left: 1.6em;
    box-shadow: var(--up-bevel), ${THICKNESS}, var(--up-ground);
}
.up-cover::before, .up-cover::after { content: ""; position: absolute; pointer-events: none; }
.up-cover::before {
    left: 1.9em; top: 0; bottom: 0; width: 0.4em;
    box-shadow: inset 0.12em 0 0.15em color-mix(in srgb, var(--up-ink) 55%, transparent), 1px 0 0 color-mix(in srgb, var(--up-paper) 14%, transparent);
}
.up-cover::after {
    inset: 2.4em 2.4em 2.4em 3.9em; border: 1px solid color-mix(in srgb, var(--up-ink) 70%, transparent);
    box-shadow: 1px 1px 0 color-mix(in srgb, var(--up-paper) 18%, transparent), inset 1px 1px 0 color-mix(in srgb, var(--up-paper) 18%, transparent);
}
.up-cover__mark { width: 4.6em; height: 4.6em; object-fit: contain; filter: drop-shadow(0 -1px 0 color-mix(in srgb, var(--up-ink) 60%, transparent)); }
.up-cover__title {
    margin: 0; font-family: var(--up-display-font); font-variant: small-caps; letter-spacing: 0.14em; font-size: 2em; font-weight: 600;
    color: var(--up-gold-leaf); text-align: center; padding: 0 2em; text-shadow: 0 -1px 0 color-mix(in srgb, var(--up-ink) 60%, transparent);
}
.up-turn__board {
    position: absolute; inset: -0.6em 0 -1.05em -0.85em; border-radius: 0.6em 0 0 0.6em;
    background: ${LEATHER} var(--up-cover); background-blend-mode: multiply; box-shadow: var(--up-bevel), ${BOARD_EDGE};
}
.up-turn__ground {
    position: absolute; z-index: -1; inset: -0.6em -0.85em -1.05em; border-radius: 0.6em; pointer-events: none; opacity: 0;
    box-shadow: var(--up-ground); clip-path: inset(-5em 50% -5em -5em);
}
.up-book--shut::before { clip-path: inset(-5em -5em -5em 50%); }
.up-book--shut > .up-book__page--left { visibility: hidden; }
.up-turn__face--front > .up-turn__shade { inset: -0.6em -0.85em -1.05em 0; border-radius: 0 0.6em 0.6em 0; }
.up-turn__face--back > .up-turn__shade { inset: -0.6em 0 -1.05em -0.85em; border-radius: 0.6em 0 0 0.6em; }
.up-turn__shade { position: absolute; inset: 0; z-index: 2; background: var(--up-ink); opacity: 0; }
.up-turning .up-zone, .up-turning .up-stage { visibility: hidden; }

.up-shell { container: up-shell / size; }
@container up-shell (max-height: 44em) {
    .up-shell .up-book__page--left { padding: 2.2em 2.5em 2em; }
    .up-shell .up-book__page--right { padding: 2.1em 2.3em 2em 2.5em; }
    .up-shell .up-book__page::before { inset: 0.8em; }
    .up-shell .up-book__page::after { inset: 1.05em; }
    .up-shell .up-book__contents {
        flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; margin-right: -1em; padding: 0.2em 1em 0.6em 0;
        -webkit-mask-image: linear-gradient(to bottom, transparent, #000 0.5em, #000 calc(100% - 1em), transparent);
        mask-image: linear-gradient(to bottom, transparent, #000 0.5em, #000 calc(100% - 1em), transparent);
    }
    .up-shell .up-book__contents > * { flex-shrink: 0; }
    .up-shell .up-toc { overflow: visible; margin-right: 0; padding-right: 0; }
    .up-shell .up-book__head { margin-bottom: 0.8em; }
    .up-shell .up-brand__mark { width: 2em; height: 2em; }
    .up-shell .up-page-head__title { margin-top: 0.4em; font-size: 2.1em; }
    .up-shell .up-main { gap: 0.6em; }
    .up-shell .up-sync__side { display: block; overflow-y: auto; margin-right: -0.55em; padding-right: 0.55em; }
    .up-shell .up-sync__side > * { margin-bottom: 0.8em; }
    .up-shell :is(.up-sync__list, .up-sync__tab) { overflow: visible; margin-right: 0 !important; padding-right: 0; }
    .up-shell .up-zone-row { flex-wrap: wrap; gap: 0.2em 0.6em; }
    .up-shell .up-zone-row__name { flex-basis: 4.5em; white-space: normal; }
    .up-shell :is(.up-section__description, .up-switch__description, .up-book__foot, .up-footer__note) { font-size: 0.86em; }
}
@container up-shell (max-height: 24em) {
    .up-shell .up-page-head__title { font-size: 1.5em; }
    .up-shell .up-page-head__title::first-letter { font-size: 1.4em; }
    .up-shell .up-book__head .up-ornament { display: none; }
}
@container up-shell (max-width: 50em) {
    .up-shell .up-book__page--left { padding: 1.4em 1.4em 1.2em; }
    .up-shell .up-book__page--right { padding: 1.3em 1.2em 1.2em 1.4em; }
    .up-shell .up-book__page::before { inset: 0.4em; }
    .up-shell .up-book__page::after { inset: 0.65em; }
    .up-shell .up-button { white-space: normal; }
    .up-shell .up-switch { gap: 0.6em; }
    .up-shell .up-footer { flex-wrap: wrap; padding-top: 0.4em; }
    .up-shell .up-footer > .up-button[aria-disabled="true"] { display: none; }
    .up-shell .up-row { flex-wrap: wrap !important; }
    .up-shell .up-event-log__row { grid-template-columns: minmax(0, 1fr); gap: 0.2em; }
    .up-shell .up-row > .up-input { flex: 1 1 100% !important; }
    .up-shell .up-sync { grid-template-columns: minmax(0, 1fr) 5.2em; gap: 0.6em; }
    .up-shell .up-section__aside { margin-left: 0; flex-wrap: wrap; }
    .up-shell .up-button--ghost { padding-left: 0; text-align: left; }
    .up-shell .up-zone-row { padding-inline: 0; }
}
@media (pointer: coarse) {
    .up-shell .up-toc__item { padding: 0.65em 0; }
    .up-shell .up-form-row { min-height: 2.9em; }
}
@media (hover: hover) and (pointer: fine) {
    .up-toc__item:not([aria-current="page"]):hover { color: var(--up-rubric); }
    .up-clasp:hover .up-clasp__plate { background-color: var(--up-gold-hover); }
    .up-toc__item:not([aria-current="page"]):hover .up-toc__leader { border-color: color-mix(in srgb, var(--up-rubric) 50%, transparent); }
}
`;
