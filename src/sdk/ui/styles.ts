/**
 * Stylesheet of every SDK widget, injected once. Apple-style dark appearance: neutral grey grouped
 * surfaces, hairline separators, iOS switches and segmented controls, with the mod's bronze as
 * the tint colour. Colors are CSS variables so a mod can retheme.
 *
 * Sizes are in `em`: a screen's shell sets its font size from the canvas, so the whole layout
 * scales with BC's canvas.
 *
 * Cards and the sidebar are translucent fills without `backdrop-filter`: they sit over BC's canvas,
 * which repaints every frame, so a blur would cost every frame and show nothing. Real blur is kept
 * for the modal and toasts, which float over the game.
 */

const STYLE_ID = "up-sdk-styles";

const CSS = `
:root {
    --up-ui-font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif;
    --up-display-font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif;
    --up-sidebar: rgba(36, 36, 38, 0.72);
    --up-card: rgba(44, 44, 46, 0.78);
    --up-card-2: rgba(58, 58, 60, 0.55);
    --up-fill: rgba(118, 118, 128, 0.24);
    --up-fill-2: rgba(118, 118, 128, 0.16);
    --up-field: rgba(118, 118, 128, 0.2);
    --up-line: rgba(84, 84, 88, 0.55);
    --up-line-strong: rgba(142, 142, 147, 0.45);
    --up-hairline: rgba(255, 255, 255, 0.07);
    --up-text: #f5f5f7;
    --up-muted: rgba(235, 235, 245, 0.62);
    --up-dim: rgba(235, 235, 245, 0.34);
    --up-accent: #d4964b;
    --up-accent-2: #ebbb6a;
    --up-accent-fill: #b8772f;
    --up-accent-ink: #ffffff;
    --up-accent-soft: rgba(212, 150, 75, 0.18);
    --up-ok: #30d158;
    --up-info: #0a84ff;
    --up-info-text: #64d2ff;
    --up-warn: #ff9f0a;
    --up-danger: #ff453a;
    --up-danger-text: #ff6961;
    --up-ease: cubic-bezier(0.32, 0.72, 0, 1);
}
.up-el {
    box-sizing: border-box; font-family: var(--up-ui-font); color: var(--up-text); z-index: 10;
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
}
.up-el *, .up-el *::before, .up-el *::after { box-sizing: border-box; }
.up-el svg { flex-shrink: 0; }
.up-icon { width: 1em; height: 1em; overflow: visible; }
.up-el[hidden], .up-el [hidden] { display: none !important; }
.up-el ::-webkit-scrollbar { width: 0.45em; height: 0.45em; }
.up-el ::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.18); border-radius: 1em; }
.up-el ::-webkit-scrollbar-track { background: transparent; }
.up-el :focus-visible { outline: 0.15em solid var(--up-accent); outline-offset: 0.12em; }
.up-el .up-input:focus-visible, .up-input:focus-visible { outline: none; }

/* ------------------------------- shell ------------------------------- */
.up-shell { display: flex; flex-direction: column; padding: 1.1em 1.4em 1.2em; line-height: 1.38; }
.up-shell__header { display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: 0 0.2em; }
.up-brand { display: flex; align-items: center; gap: 0.85em; min-width: 0; }
.up-brand__mark {
    width: 2.6em; height: 2.6em; border-radius: 0.62em; display: flex; align-items: center; justify-content: center;
    background: linear-gradient(160deg, #f0c27a 0%, #c98a3d 55%, #94591f 100%); color: #fff;
    box-shadow: inset 0 0.06em 0 rgba(255, 255, 255, 0.35), 0 0.25em 0.8em rgba(0, 0, 0, 0.35);
}
.up-brand__mark svg { width: 1.3em; height: 1.3em; filter: drop-shadow(0 0.04em 0.06em rgba(0, 0, 0, 0.25)); }
.up-brand__texts { min-width: 0; }
.up-brand__title {
    margin: 0; font-family: var(--up-display-font); font-size: 1.5em; font-weight: 700; letter-spacing: -0.022em; line-height: 1.15;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.up-brand__subtitle { margin: 0.1em 0 0; font-size: 0.82em; color: var(--up-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.up-shell__body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1em; margin-top: 1em; }
.up-shell__body--nav { display: grid; grid-template-columns: 14.5em minmax(0, 1fr); gap: 1.2em; }

.up-iconbtn {
    width: 2.1em; height: 2.1em; border-radius: 50%; border: none; background: var(--up-fill);
    color: var(--up-muted); display: flex; align-items: center; justify-content: center; cursor: pointer; position: relative;
    transition: background 150ms ease, color 150ms ease, transform 100ms ease-out;
}
.up-iconbtn:hover { background: rgba(118, 118, 128, 0.36); color: var(--up-text); }
.up-iconbtn:active { transform: scale(0.92); }
.up-iconbtn svg { width: 0.95em; height: 0.95em; }

/* -------------------------------- nav -------------------------------- */
.up-nav {
    display: flex; flex-direction: column; gap: 0.15em; padding: 0.55em; min-height: 0; overflow-y: auto;
    background: var(--up-sidebar); border: 1px solid var(--up-hairline); border-radius: 1em;
}
.up-nav__item {
    display: flex; align-items: center; gap: 0.65em; width: 100%; padding: 0.4em 0.55em; border: none; border-radius: 0.55em;
    background: none; color: var(--up-text); font: inherit; font-size: 0.95em; font-weight: 500; text-align: left; cursor: pointer;
    transition: background 120ms ease, transform 100ms ease-out;
}
.up-nav__item:hover { background: rgba(255, 255, 255, 0.06); }
.up-nav__item:active { transform: scale(0.98); }
.up-nav__item[aria-current="page"] { background: var(--up-accent-fill); color: #fff; }
.up-nav__tile {
    --up-tile: var(--up-accent);
    width: 1.75em; height: 1.75em; border-radius: 0.42em; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: var(--up-tile); color: var(--up-tile-ink, #fff); box-shadow: inset 0 0.05em 0 rgba(255, 255, 255, 0.22);
}
.up-nav__tile svg { width: 0.95em; height: 0.95em; }
.up-nav__item[aria-current="page"] .up-nav__tile { box-shadow: inset 0 0.05em 0 rgba(255, 255, 255, 0.22), 0 0 0 1px rgba(255, 255, 255, 0.25); }
.up-nav__spacer { flex: 1; }
.up-nav__note { padding: 0.6em 0.6em 0.2em; font-size: 0.72em; color: var(--up-dim); }

.up-column { display: flex; flex-direction: column; gap: 0.9em; min-height: 0; min-width: 0; }
.up-main { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 1.1em; padding-right: 0.35em; }
.up-footer {
    display: flex; align-items: center; justify-content: flex-end; gap: 0.7em; padding: 0.65em 0.8em;
    background: var(--up-card); border: 1px solid var(--up-hairline); border-radius: 0.9em; margin-right: 0.35em;
}
.up-footer__note { margin-right: auto; font-size: 0.8em; color: var(--up-muted); }

/* ------------------------------- layout ------------------------------ */
.up-page-head { display: flex; flex-direction: column; gap: 0.25em; padding: 0 0.15em; }
.up-page-head__title { margin: 0; font-family: var(--up-display-font); font-size: 1.4em; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }
.up-page-head__text { margin: 0; font-size: 0.86em; color: var(--up-muted); max-width: 52em; }
.up-grid { display: grid; gap: 1em; align-items: start; }
.up-grid--2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.up-grid--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.up-grid--4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.up-row { display: flex; align-items: center; gap: 0.6em; flex-wrap: wrap; }
.up-row--end { justify-content: flex-end; }
.up-stack { display: flex; flex-direction: column; gap: 0.6em; }

.up-section {
    display: flex; flex-direction: column; gap: 0.85em; padding: 0.95em 1.05em;
    background: var(--up-card); border: 1px solid var(--up-hairline); border-radius: 0.9em;
}
.up-section__head { display: flex; align-items: center; gap: 0.7em; }
.up-section__icon {
    --up-tile: var(--up-accent);
    width: 1.9em; height: 1.9em; border-radius: 0.46em; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: var(--up-tile); color: var(--up-tile-ink, #fff); box-shadow: inset 0 0.05em 0 rgba(255, 255, 255, 0.22);
    align-self: flex-start;
}
.up-section__icon svg { width: 1em; height: 1em; }
.up-section__texts { flex: 1; min-width: 0; }
.up-section__title { margin: 0; font-size: 1em; font-weight: 600; letter-spacing: -0.01em; }
.up-section__description { margin: 0.12em 0 0; font-size: 0.8em; color: var(--up-muted); white-space: pre-line; }
.up-section__aside { margin-left: auto; display: flex; gap: 0.5em; align-items: center; }
.up-section__body { display: flex; flex-direction: column; gap: 0.7em; }

/* -------------------------------- text ------------------------------- */
.up-text { margin: 0; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
.up-text--muted { color: var(--up-muted); font-size: 0.86em; }
.up-text--small { font-size: 0.8em; color: var(--up-muted); }
.up-text--callout, .up-text--warning, .up-text--danger, .up-text--success {
    font-size: 0.85em; padding: 0.65em 0.85em; border-radius: 0.65em;
}
.up-text--callout { color: #f1dcc0; background: var(--up-accent-soft); }
.up-text--warning { color: #ffc56b; background: rgba(255, 159, 10, 0.14); }
.up-text--danger { color: var(--up-danger-text); background: rgba(255, 69, 58, 0.14); }
.up-text--success { color: #5fe07f; background: rgba(48, 209, 88, 0.14); }

/* ------------------------------ buttons ------------------------------ */
.up-button {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.45em; position: relative;
    padding: 0.55em 1em; border-radius: 0.6em; border: none;
    background: var(--up-fill); color: var(--up-text); font: inherit; font-size: 0.9em; font-weight: 600; letter-spacing: -0.005em;
    cursor: pointer; text-decoration: none; text-align: center; line-height: 1.2; user-select: none; white-space: nowrap;
    transition: background 150ms ease, color 150ms ease, filter 150ms ease, transform 100ms ease-out;
}
.up-button:hover { background: rgba(118, 118, 128, 0.34); }
.up-button:active { transform: scale(0.97); filter: brightness(0.92); }
.up-button svg, .up-button img { width: 1em; height: 1em; object-fit: contain; }
.up-button--primary { background: var(--up-accent-fill); color: var(--up-accent-ink); }
.up-button--primary:hover { background: #c6843a; }
.up-button--ghost { background: transparent; color: var(--up-accent-2); }
.up-button--ghost:hover { background: var(--up-accent-soft); }
.up-button--danger { background: rgba(255, 69, 58, 0.16); color: var(--up-danger-text); }
.up-button--danger:hover { background: rgba(255, 69, 58, 0.26); }
.up-button--icon { padding: 0.55em; }
.up-button--wide { width: 100%; }
.up-button[aria-disabled="true"], .up-button:disabled { opacity: 0.38; cursor: not-allowed; transform: none; filter: none; }
.up-button--primary[aria-disabled="true"]:hover { background: var(--up-accent-fill); }
.up-button--secondary[aria-disabled="true"]:hover { background: var(--up-fill); }

.up-tooltip {
    position: absolute; top: 50%; transform: translateY(-50%); white-space: nowrap; pointer-events: none; z-index: 5;
    background: rgba(40, 40, 42, 0.96); color: var(--up-text); border: 1px solid var(--up-hairline);
    box-shadow: 0 0.3em 1em rgba(0, 0, 0, 0.35);
    padding: 0.35em 0.65em; border-radius: 0.5em; font-size: 0.75em; font-weight: 500; opacity: 0; transition: opacity 150ms ease;
}
.up-tooltip--left { right: calc(100% + 0.6em); }
.up-tooltip--right { left: calc(100% + 0.6em); }
.up-tooltip--top { top: auto; bottom: calc(100% + 0.5em); left: 50%; transform: translateX(-50%); }
:hover > .up-tooltip { opacity: 1; transition-delay: 250ms; }

/* ------------------------------- fields ------------------------------ */
.up-input {
    width: 100%; padding: 0.58em 0.78em; border-radius: 0.6em; border: 1px solid transparent;
    background: var(--up-field); color: var(--up-text); font: inherit; font-size: 0.95em; outline: none; resize: none;
    color-scheme: dark; transition: border-color 150ms ease, box-shadow 150ms ease, background 150ms ease;
}
.up-input:hover:not(:disabled):not(:focus) { background: rgba(118, 118, 128, 0.26); }
.up-input:focus { border-color: var(--up-accent); box-shadow: 0 0 0 0.2em rgba(212, 150, 75, 0.35); }
.up-input::placeholder { color: var(--up-dim); }
.up-input:disabled { opacity: 0.45; cursor: not-allowed; }
textarea.up-input { line-height: 1.5; }
.up-input--valid { border-color: var(--up-ok) !important; box-shadow: 0 0 0 0.2em rgba(48, 209, 88, 0.25) !important; }
.up-input--invalid { border-color: var(--up-danger) !important; box-shadow: 0 0 0 0.2em rgba(255, 69, 58, 0.25) !important; }
.up-pin { display: flex; gap: 0.45em; }
.up-input--pin {
    width: 2.5em; height: 2.9em; padding: 0; text-align: center; font-size: 1.3em; font-weight: 600;
    font-variant-numeric: tabular-nums; border-radius: 0.55em;
}
.up-field-label { margin: 0; font-size: 0.75em; font-weight: 500; color: var(--up-muted); text-transform: uppercase; letter-spacing: 0.03em; }

/* ------------------------------ switches ----------------------------- */
.up-switch {
    display: flex; align-items: center; justify-content: space-between; gap: 1em; position: relative;
    padding: 0.5em 0.1em; border-radius: 0.5em; cursor: pointer; user-select: none;
}
.up-section__body > .up-switch + .up-switch { margin-top: -0.7em; border-top: 1px solid var(--up-line); border-radius: 0; padding-top: 0.75em; }
.up-switch__texts { min-width: 0; }
.up-switch__label { margin: 0; font-size: 0.95em; font-weight: 500; }
.up-switch__description { margin: 0.12em 0 0; font-size: 0.8em; color: var(--up-muted); }
.up-switch__track {
    width: 2.55em; height: 1.55em; border-radius: 1em; background: rgba(120, 120, 128, 0.36); position: relative; flex-shrink: 0;
    transition: background 250ms ease;
}
.up-switch__track::after {
    content: ""; position: absolute; top: 0.1em; left: 0.1em; width: 1.35em; height: 1.35em; border-radius: 0.7em;
    background: #fff; box-shadow: 0 0.1em 0.3em rgba(0, 0, 0, 0.3), 0 0 0 0.02em rgba(0, 0, 0, 0.04);
    transition: transform 300ms var(--up-ease), width 200ms var(--up-ease);
}
.up-switch[aria-checked="true"] .up-switch__track { background: var(--up-ok); }
.up-switch[aria-checked="true"] .up-switch__track::after { transform: translateX(1em); }
.up-switch:not([aria-disabled="true"]):active .up-switch__track::after { width: 1.6em; }
.up-switch[aria-checked="true"]:not([aria-disabled="true"]):active .up-switch__track::after { transform: translateX(0.75em); }
.up-switch[aria-disabled="true"] { cursor: not-allowed; }
.up-switch[aria-disabled="true"] .up-switch__track, .up-switch[aria-disabled="true"] .up-switch__texts { opacity: 0.45; }

/* ----------------------------- segmented ----------------------------- */
.up-seg {
    display: flex; flex-wrap: wrap; gap: 0.12em; padding: 0.14em; border-radius: 0.62em; background: var(--up-fill);
}
.up-seg--vertical { flex-direction: column; }
.up-seg__opt {
    flex: 1 1 auto; padding: 0.42em 0.85em; border: none; border-radius: 0.48em; background: transparent;
    color: var(--up-text); font: inherit; font-size: 0.86em; font-weight: 500; cursor: pointer; white-space: nowrap;
    transition: background 200ms var(--up-ease), box-shadow 200ms var(--up-ease), transform 100ms ease-out;
}
.up-seg--vertical .up-seg__opt { text-align: left; }
.up-seg__opt:hover:not(:disabled):not([aria-checked="true"]) { background: rgba(255, 255, 255, 0.05); }
.up-seg__opt:active:not(:disabled) { transform: scale(0.97); }
.up-seg__opt[aria-checked="true"] {
    background: #636366; color: #fff; font-weight: 600;
    box-shadow: 0 0.12em 0.4em rgba(0, 0, 0, 0.3), inset 0 0.04em 0 rgba(255, 255, 255, 0.12);
}
.up-seg__opt:disabled { opacity: 0.3; cursor: not-allowed; }
.up-seg__opt[aria-checked="true"]:disabled { opacity: 0.75; }

select.up-input { cursor: pointer; }
select.up-input option { background: #2c2c2e; color: var(--up-text); }

/* ---------------------------- data display --------------------------- */
.up-chip {
    display: inline-flex; align-items: center; gap: 0.35em; padding: 0.22em 0.65em; border-radius: 1em; white-space: nowrap;
    font-size: 0.75em; font-weight: 600; background: var(--up-fill); color: var(--up-text);
}
.up-chip svg { width: 0.95em; height: 0.95em; }
.up-chip--ok { color: #5fe07f; background: rgba(48, 209, 88, 0.16); }
.up-chip--info { color: var(--up-info-text); background: rgba(10, 132, 255, 0.18); }
.up-chip--warn { color: #ffc56b; background: rgba(255, 159, 10, 0.16); }
.up-chip--danger { color: var(--up-danger-text); background: rgba(255, 69, 58, 0.16); }
.up-chip--accent { color: var(--up-accent-2); background: var(--up-accent-soft); }

.up-kv { display: flex; flex-direction: column; }
.up-kv__row { display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: 0.55em 0; border-bottom: 1px solid var(--up-line); }
.up-kv__row:last-child { border-bottom: none; }
.up-kv__key { color: var(--up-muted); font-size: 0.88em; }
.up-kv__value { font-weight: 500; text-align: right; overflow-wrap: anywhere; }

.up-stat {
    padding: 0.85em 0.95em; border-radius: 0.9em; background: var(--up-card); border: 1px solid var(--up-hairline);
    display: flex; gap: 0.75em; align-items: center;
}
.up-stat__icon {
    width: 2.1em; height: 2.1em; border-radius: 0.5em; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: var(--up-accent); color: #fff; box-shadow: inset 0 0.05em 0 rgba(255, 255, 255, 0.22);
}
.up-stat__icon svg { width: 1.05em; height: 1.05em; }
.up-stat__label { margin: 0; font-size: 0.75em; color: var(--up-muted); }
.up-stat__value { margin: 0.05em 0 0; font-family: var(--up-display-font); font-size: 1.25em; font-weight: 700; letter-spacing: -0.015em; font-variant-numeric: tabular-nums; }

.up-checklist { display: flex; flex-direction: column; gap: 0.55em; margin: 0; padding: 0; list-style: none; }
.up-checklist__item { display: flex; gap: 0.65em; align-items: flex-start; font-size: 0.9em; }
.up-checklist__mark {
    width: 1.45em; height: 1.45em; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: var(--up-fill); color: var(--up-dim); margin-top: 0.02em;
}
.up-checklist__mark svg { width: 0.75em; height: 0.75em; }
.up-checklist__item--on .up-checklist__mark { background: var(--up-ok); color: #fff; }
.up-checklist__item--off { color: var(--up-dim); }

.up-hero {
    display: flex; align-items: center; gap: 1.2em; padding: 1.3em 1.5em; border-radius: 1.1em; border: 1px solid var(--up-hairline);
    background:
        radial-gradient(90% 160% at 0% 0%, rgba(235, 187, 106, 0.22), rgba(235, 187, 106, 0) 60%),
        var(--up-card);
}
.up-hero__mark {
    width: 4em; height: 4em; border-radius: 0.95em; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: linear-gradient(160deg, #f0c27a 0%, #c98a3d 55%, #94591f 100%); color: #fff;
    box-shadow: inset 0 0.08em 0 rgba(255, 255, 255, 0.35), 0 0.5em 1.4em rgba(0, 0, 0, 0.4);
}
.up-hero__mark svg { width: 1.9em; height: 1.9em; filter: drop-shadow(0 0.05em 0.08em rgba(0, 0, 0, 0.25)); }
.up-hero__title { margin: 0; font-family: var(--up-display-font); font-size: 1.65em; font-weight: 700; letter-spacing: -0.025em; line-height: 1.1; }
.up-hero__text { margin: 0.3em 0 0; color: var(--up-muted); font-size: 0.9em; max-width: 46em; }

/* Grouped inset list: one rounded surface, rows split by hairlines. */
.up-list {
    display: flex; flex-direction: column; background: var(--up-card); border: 1px solid var(--up-hairline);
    border-radius: 0.9em; overflow: hidden;
}
.up-list__row { display: flex; align-items: center; gap: 0.9em; padding: 0.7em 1em; position: relative; }
.up-list__row + .up-list__row::before {
    content: ""; position: absolute; top: 0; left: 1em; right: 0; height: 1px; background: var(--up-line);
}
.up-list__texts { flex: 1; min-width: 0; }
.up-list__title { margin: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-list__meta { margin: 0.25em 0 0; display: flex; gap: 0.35em; flex-wrap: wrap; }
.up-empty { padding: 2.2em 1em; text-align: center; color: var(--up-muted); background: var(--up-fill-2); border-radius: 0.9em; }
.up-empty svg { width: 2.2em; height: 2.2em; color: var(--up-dim); margin-bottom: 0.4em; }

/* ------------------------------ event log ---------------------------- */
.up-event-log { display: flex; flex-direction: column; background: var(--up-card-2); border-radius: 0.7em; overflow: hidden; }
.up-event-log > .up-empty { background: none; }
.up-event-log__row { display: grid; grid-template-columns: 11.5em minmax(0, 1fr); gap: 1em; padding: 0.55em 0.85em; font-size: 0.85em; }
.up-event-log__row + .up-event-log__row { border-top: 1px solid var(--up-line); }
.up-event-log__row--warning { background: rgba(255, 69, 58, 0.12); color: #ffb3ad; }
.up-event-log__time { color: var(--up-muted); font-variant-numeric: tabular-nums; }

/* --------------------------- member numbers -------------------------- */
.up-members { display: flex; flex-direction: column; gap: 0.6em; }
.up-members__chips {
    display: flex; flex-wrap: wrap; align-content: flex-start; gap: 0.4em; min-height: 3.2em; max-height: 11em; overflow-y: auto;
    padding: 0.55em; border-radius: 0.65em; background: var(--up-fill-2);
}
.up-members__chip {
    display: inline-flex; align-items: center; gap: 0.3em; padding: 0.28em 0.4em 0.28em 0.75em; border-radius: 1em;
    background: var(--up-fill); font-size: 0.85em; font-variant-numeric: tabular-nums;
}
.up-members__remove {
    width: 1.3em; height: 1.3em; border-radius: 50%; border: none; background: rgba(255, 255, 255, 0.1); color: var(--up-muted);
    cursor: pointer; font: inherit; font-weight: 700; padding: 0; line-height: 1; display: inline-flex; align-items: center; justify-content: center;
}
.up-members__remove:hover { background: var(--up-danger); color: #fff; }
.up-members__empty { color: var(--up-dim); font-size: 0.85em; padding: 0.2em; }

/* -------------------------------- sync ------------------------------- */
/* The sync page fills the page height: the padlock list scrolls inside its card, the Apply button stays visible. */
.up-main--fill { overflow: hidden; }
.up-sync { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 25.5em; gap: 1.2em; }
.up-sync__side { display: flex; flex-direction: column; gap: 1em; min-height: 0; }
.up-sync__zones { flex: 1; min-height: 0; }
.up-sync__zones > .up-section__body { flex: 1; min-height: 0; }
.up-sync__list {
    flex: 1; min-height: 4em; overflow-y: auto; display: flex; flex-direction: column;
    background: var(--up-card-2); border-radius: 0.7em;
}
.up-sync__list > * { flex-shrink: 0; }
.up-zone-row {
    display: flex; align-items: center; gap: 0.75em; width: 100%; padding: 0.55em 0.8em; position: relative;
    background: transparent; border: none; color: var(--up-text); font: inherit; font-size: 0.9em;
    text-align: left; cursor: pointer; transition: background 120ms ease;
}
.up-zone-row + .up-zone-row::before {
    content: ""; position: absolute; top: 0; left: 2.75em; right: 0; height: 1px; background: var(--up-line);
}
.up-zone-row:hover:not(:disabled), .up-zone-row--hover { background: rgba(255, 255, 255, 0.05); }
.up-zone-row:active:not(:disabled) { background: rgba(255, 255, 255, 0.09); }
.up-zone-row__tick {
    width: 1.3em; height: 1.3em; border-radius: 50%; border: 1.5px solid var(--up-line-strong); flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; color: #fff;
    transition: background 150ms ease, border-color 150ms ease;
}
.up-zone-row__tick svg { width: 0.7em; height: 0.7em; opacity: 0; transform: scale(0.6); transition: opacity 150ms ease, transform 200ms var(--up-ease); }
.up-zone-row__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-zone-row--selected { background: rgba(212, 150, 75, 0.14); }
.up-zone-row--selected .up-zone-row__tick { background: var(--up-accent-fill); border-color: var(--up-accent-fill); }
.up-zone-row--selected .up-zone-row__tick svg { opacity: 1; transform: none; }
.up-zone-row:disabled { opacity: 0.45; cursor: not-allowed; }

.up-stage { pointer-events: none; border: 1px solid var(--up-hairline); border-radius: 1.2em; z-index: 11; }
.up-zone {
    position: fixed; z-index: 12; padding: 0; border: 2px dashed rgba(235, 187, 106, 0.85); border-radius: 0.35em;
    background: rgba(212, 150, 75, 0.14); cursor: pointer; transition: background 120ms ease, box-shadow 120ms ease, border-color 120ms ease;
}
.up-zone:hover, .up-zone--hover { background: rgba(235, 187, 106, 0.3); }
.up-zone--synced { border: 2px solid var(--up-info); background: rgba(10, 132, 255, 0.2); }
.up-zone--limited {
    border: 2px solid rgba(255, 69, 58, 0.85); cursor: not-allowed;
    background: repeating-linear-gradient(45deg, rgba(255, 69, 58, 0.3) 0 0.35em, rgba(255, 69, 58, 0.06) 0.35em 0.7em);
}
.up-zone--selected {
    border: 3px solid #ffd58a; background: rgba(255, 213, 138, 0.45);
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.45), 0 0 1.1em rgba(255, 213, 138, 0.6);
}
.up-zone--current { outline: 2px dotted #fff; outline-offset: 3px; }
.up-legend { display: flex; flex-wrap: wrap; gap: 0.5em 1em; }
.up-legend__item { display: flex; align-items: center; gap: 0.45em; font-size: 0.78em; color: var(--up-muted); }
.up-legend__swatch { width: 1.1em; height: 1.1em; position: static; cursor: default; flex-shrink: 0; }

/* ------------------------------- toasts ------------------------------ */
.up-toasts { position: fixed; top: 1vh; right: 1vw; display: flex; flex-direction: column; gap: 0.5em; z-index: 100001; width: min(380px, 80vw); }
.up-toast {
    display: flex; gap: 0.65em; align-items: flex-start; padding: 0.8em 1em; border-radius: 16px; cursor: pointer;
    background: rgba(44, 44, 46, 0.78); color: var(--up-text);
    -webkit-backdrop-filter: blur(24px) saturate(180%); backdrop-filter: blur(24px) saturate(180%);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4); border: 1px solid rgba(255, 255, 255, 0.09);
    font-family: var(--up-ui-font); font-size: 15px; -webkit-font-smoothing: antialiased;
    animation: up-toast-in 380ms var(--up-ease);
}
.up-toast::before { content: ""; width: 0.55em; height: 0.55em; margin-top: 0.42em; border-radius: 50%; flex-shrink: 0; background: var(--up-accent); }
.up-toast--success::before { background: var(--up-ok); }
.up-toast--error::before { background: var(--up-danger); }
.up-toast--warning::before { background: var(--up-warn); }
.up-toast:has(.up-toast__spinner)::before { display: none; }
.up-toast__title { font-weight: 600; margin: 0 0 0.15em; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; color: rgba(235, 235, 245, 0.8); }
.up-toast__spinner {
    width: 1.1em; height: 1.1em; flex-shrink: 0; margin-top: 0.15em; border-radius: 50%;
    border: 2.5px solid rgba(255, 255, 255, 0.18); border-top-color: var(--up-text); animation: up-spin 800ms linear infinite;
}

/* ------------------------------- modal ------------------------------- */
.up-modal-overlay {
    position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; padding: 20px;
    background: rgba(0, 0, 0, 0.45); font-family: var(--up-ui-font); color: var(--up-text); -webkit-font-smoothing: antialiased;
    animation: up-fade-in 200ms ease-out;
}
.up-modal {
    width: 100%; max-width: 540px; overflow: hidden; border-radius: 20px; outline: none;
    background: rgba(40, 40, 42, 0.86); border: 1px solid rgba(255, 255, 255, 0.1);
    -webkit-backdrop-filter: blur(40px) saturate(180%); backdrop-filter: blur(40px) saturate(180%);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55);
    animation: up-modal-in 380ms var(--up-ease);
}
.up-modal__head { padding: 22px 24px 4px; font-size: 19px; font-weight: 700; letter-spacing: -0.02em; }
.up-modal__body { display: flex; flex-direction: column; gap: 12px; max-height: 65vh; overflow-y: auto; padding: 10px 24px 20px; font-size: 15px; line-height: 1.5; color: rgba(235, 235, 245, 0.82); }
.up-modal__body p { margin: 0; }
.up-modal__warning { font-weight: 600; color: var(--up-danger-text); background: rgba(255, 69, 58, 0.14); border-radius: 12px; padding: 12px 14px; }
.up-modal__foot { display: flex; justify-content: flex-end; gap: 10px; padding: 4px 24px 22px; }
.up-modal .up-button { font-size: 15px; padding: 9px 18px; border-radius: 10px; }
.up-modal .up-input { font-size: 16px; }

/* ----------------------------- chat notes ---------------------------- */
.up-local { background: rgba(212, 150, 75, 0.12); border-radius: 0.5em; padding: 0.3em 0.6em; margin: 0.2em 0; }
.up-local__action { display: inline-flex; margin: 0.3em 0.4em 0 0; padding: 0.25em 0.85em; font-size: 0.9em; border-radius: 1em; }

@keyframes up-toast-in { from { opacity: 0; transform: translateY(-12px) scale(0.97); } to { opacity: 1; transform: none; } }
@keyframes up-modal-in { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }
@keyframes up-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes up-spin { to { transform: rotate(360deg); } }
@keyframes up-pulse { 50% { outline-color: rgba(255, 255, 255, 0.25); } }
.up-zone--current { animation: up-pulse 1.2s ease-in-out infinite; }

@media (prefers-reduced-motion: reduce) {
    .up-toast, .up-modal { animation: up-fade-in 200ms ease-out; }
    .up-toast__spinner { animation-duration: 2400ms; }
    .up-zone--current { animation: none; }
    .up-switch__track::after { transition: none; }
    .up-button:active, .up-iconbtn:active, .up-nav__item:active, .up-seg__opt:active { transform: none; }
}
@media (prefers-reduced-transparency: reduce) {
    .up-toast { background: #2c2c2e; -webkit-backdrop-filter: none; backdrop-filter: none; }
    .up-modal { background: #2c2c2e; -webkit-backdrop-filter: none; backdrop-filter: none; }
    :root { --up-card: #2c2c2e; --up-sidebar: #242426; }
}
@media (prefers-contrast: more) {
    :root { --up-hairline: rgba(255, 255, 255, 0.35); --up-line: rgba(255, 255, 255, 0.4); --up-muted: rgba(235, 235, 245, 0.82); }
    .up-button, .up-input, .up-seg { border: 1px solid rgba(255, 255, 255, 0.45); }
}
`;

export function ensureStyles(fontFamily?: string): void {
    if (fontFamily) document.documentElement.style.setProperty("--up-font", fontFamily);
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
}
