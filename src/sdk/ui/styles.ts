/**
 * Stylesheet of every SDK widget, injected once. Apple-style grouped settings on ivory parchment:
 * white cards with gold hairlines, gold corner brackets, gold serif titles, outlined buttons and a
 * solid gold main button, after the mod's winged gold padlock. Colors are CSS variables so a mod
 * can retheme.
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
    --up-display-font: "Palatino Linotype", "Book Antiqua", Palatino, "Cormorant Garamond", Georgia, serif;
    --up-sidebar: #d6c8aa;
    --up-card: #e8ddc5;
    --up-card-2: #dfd3b8;
    --up-fill: rgba(180, 138, 44, 0.12);
    --up-fill-2: rgba(180, 138, 44, 0.07);
    --up-field: #efe6d2;
    --up-line: rgba(122, 92, 30, 0.2);
    --up-line-strong: rgba(180, 138, 44, 0.5);
    --up-hairline: #bfa267;
    --up-text: #2b2418;
    --up-muted: rgba(43, 36, 24, 0.72);
    --up-dim: rgba(43, 36, 24, 0.45);
    --up-accent: #8f6a1f;
    --up-accent-2: #7a5a17;
    --up-accent-fill: #b38a35;
    --up-accent-hover: #9f7a2c;
    --up-accent-ink: #ffffff;
    --up-accent-soft: rgba(201, 162, 74, 0.14);
    --up-frame: #a98434;
    --up-ok: #2e8b45;
    --up-info: #2f6fd6;
    --up-info-text: #2f6fd6;
    --up-warn: #c77700;
    --up-danger: #c8402f;
    --up-danger-text: #b3261e;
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
.up-el ::-webkit-scrollbar-thumb { background: rgba(180, 138, 44, 0.35); border-radius: 1em; }
.up-el ::-webkit-scrollbar-track { background: transparent; }
.up-el :focus-visible { outline: 0.15em solid var(--up-accent); outline-offset: 0.12em; }
.up-el .up-input:focus-visible, .up-input:focus-visible { outline: none; }

/* ------------------------------- shell ------------------------------- */
.up-shell { display: flex; flex-direction: column; padding: 1em 1.3em 1.1em; line-height: 1.38; position: relative; }
/* Gold corner brackets around the whole window, in two strokes, like the confirmation windows. */
.up-shell::before, .up-shell::after {
    content: ""; position: absolute; pointer-events: none; z-index: 30; --len: 4.2em;
    background:
        linear-gradient(var(--up-frame), var(--up-frame)) left top / var(--len) 1.5px,
        linear-gradient(var(--up-frame), var(--up-frame)) left top / 1.5px var(--len),
        linear-gradient(var(--up-frame), var(--up-frame)) right top / var(--len) 1.5px,
        linear-gradient(var(--up-frame), var(--up-frame)) right top / 1.5px var(--len),
        linear-gradient(var(--up-frame), var(--up-frame)) left bottom / var(--len) 1.5px,
        linear-gradient(var(--up-frame), var(--up-frame)) left bottom / 1.5px var(--len),
        linear-gradient(var(--up-frame), var(--up-frame)) right bottom / var(--len) 1.5px,
        linear-gradient(var(--up-frame), var(--up-frame)) right bottom / 1.5px var(--len);
    background-repeat: no-repeat;
}
.up-shell::before { inset: 0.45em; }
.up-shell::after { inset: 0.8em; --len: 2.7em; opacity: 0.55; }
.up-shell__header { display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: 0 0.3em; }
/* With a side navigation the shell fills the canvas: a sidebar pane on the left, the page on the right. */
.up-shell--nav { padding: 0; position: relative; }
/* Above the page column, whose widgets carry z-index 10 (.up-el). */
.up-shell--nav .up-shell__header { position: absolute; top: 0.9em; right: 1.1em; z-index: 20; padding: 0; }
.up-shell--nav .up-shell__body { margin-top: 0; }
.up-brand { display: flex; align-items: center; gap: 0.85em; min-width: 0; }
.up-brand__texts { min-width: 0; }
.up-brand__mark { width: 2.4em; height: 2.4em; object-fit: contain; flex-shrink: 0; }
.up-brand { gap: 0.6em; }
.up-brand__title {
    margin: 0; font-family: var(--up-display-font); font-size: 1.22em; font-weight: 600; letter-spacing: 0.01em; line-height: 1.2;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    color: var(--up-accent);
}
.up-brand__subtitle { margin: 0.05em 0 0; font-size: 0.8em; color: var(--up-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.up-shell__body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1em; margin-top: 0.9em; }
.up-shell__body--nav { display: grid; grid-template-columns: 15em minmax(0, 1fr); gap: 0; }
.up-sidebar {
    display: flex; flex-direction: column; gap: 1.3em; min-height: 0; padding: 1em 0.75em;
    background: var(--up-sidebar); border-right: 1px solid var(--up-hairline);
}
.up-sidebar .up-brand { padding: 0 0.5em; }
/* The sidebar is narrow: a long name goes on two lines rather than being cut. */
.up-sidebar .up-brand__title { white-space: normal; overflow-wrap: anywhere; line-height: 1.1; }
.up-sidebar .up-brand__mark { width: 2.8em; height: 2.8em; }

.up-iconbtn {
    width: 1.9em; height: 1.9em; border-radius: 50%; border: none; background: var(--up-fill);
    color: var(--up-muted); display: flex; align-items: center; justify-content: center; cursor: pointer; position: relative;
    transition: background 150ms ease, color 150ms ease;
}
.up-iconbtn:hover { background: rgba(180, 138, 44, 0.2); color: var(--up-text); }
.up-iconbtn svg { width: 0.85em; height: 0.85em; }

/* -------------------------------- nav -------------------------------- */
.up-nav { display: flex; flex-direction: column; gap: 0.1em; min-height: 0; overflow-y: auto; }
.up-nav__item {
    display: flex; align-items: center; gap: 0.6em; width: 100%; padding: 0.32em 0.5em; border: none; border-radius: 0.45em;
    background: none; color: var(--up-text); font: inherit; font-size: 0.9em; text-align: left; cursor: pointer;
}
.up-nav__item:hover { background: rgba(180, 138, 44, 0.08); }
.up-nav__item[aria-current="page"] { background: var(--up-card); color: var(--up-accent-2); font-weight: 600; box-shadow: inset 0 0 0 1px var(--up-hairline); }
.up-nav__tile {
    --up-tile: var(--up-accent);
    width: 1.55em; height: 1.55em; border-radius: 0.36em; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: var(--up-tile); color: var(--up-tile-ink, #fff);
}
.up-nav__tile svg { width: 0.85em; height: 0.85em; }
.up-nav__spacer { flex: 1; }
.up-nav__note { padding: 0.6em 0.6em 0.2em; font-size: 0.72em; color: var(--up-dim); }

.up-column { display: flex; flex-direction: column; gap: 0.8em; min-height: 0; min-width: 0; padding: 1.05em 1.6em 1em; }
.up-main { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 1.4em; padding: 0 0.4em 1em 0; }
/* Forms are one centred column, like the macOS settings. */
/* Rows keep a comfortable length (label and control not too far apart), centred in the page. */
.up-main:not(.up-main--fill) > * { flex-shrink: 0; width: 100%; max-width: 62em; margin-inline: auto; }
.up-footer {
    display: flex; align-items: center; justify-content: flex-end; gap: 0.7em;
    /* Lined up with the page above it, which keeps 0.4em on the right for its scrollbar. */
    width: 100%; max-width: 62em; margin-left: max(0px, calc((100% - 62.4em) / 2));
    padding: 0.7em 0 0; border-top: 1px solid var(--up-hairline);
}
.up-footer__note { margin-right: auto; font-size: 0.8em; color: var(--up-muted); }

/* ------------------------------- layout ------------------------------ */
.up-page-head { display: flex; flex-direction: column; gap: 0.3em; padding: 0 0.6em; }
.up-page-head__title { margin: 0; font-family: var(--up-display-font); font-size: 1.3em; font-weight: 600; letter-spacing: 0.01em; line-height: 1.2; color: var(--up-accent-2); }
/* A thin gold rule under the page title, fading out like an engraved line. */
.up-page-head::after { content: ""; height: 1px; margin-top: 0.3em; background: var(--up-hairline); }
.up-page-head__text { margin: 0; font-size: 0.82em; color: var(--up-muted); }
.up-grid { display: grid; gap: 1em; align-items: start; }
.up-grid--2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.up-row { display: flex; align-items: center; gap: 0.6em; flex-wrap: wrap; }
.up-row--end { justify-content: flex-end; }
.up-stack { display: flex; flex-direction: column; gap: 0.6em; }

/* A section is a grouped list: heading above, rounded group of rows, explanation below. */
.up-section { display: flex; flex-direction: column; gap: 0.4em; }
.up-section__head { display: flex; align-items: flex-end; gap: 0.7em; padding: 0 0.6em; min-height: 1.4em; }
.up-section__title { margin: 0; font-size: 0.74em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--up-accent); }
.up-section__aside { margin-left: auto; display: flex; gap: 0.2em; align-items: center; }
.up-section__body {
    display: flex; flex-direction: column; padding: 0.1em 0.85em;
    background: var(--up-card); border: 1px solid var(--up-hairline); border-radius: 0.65em;
    box-shadow: 0 0.1em 0.35em rgba(120, 90, 30, 0.08);
}
.up-section__body > :not(.up-switch):not(.up-form-row):not(.up-link-row) { margin: 0.65em 0; }
.up-section__body > :is(.up-button:not(.up-button--wide), .up-seg) { align-self: flex-start; }
.up-section__body > :is(.up-switch, .up-form-row, .up-link-row) + :is(.up-switch, .up-form-row, .up-link-row) { border-top: 1px solid var(--up-line); }
.up-section__description { margin: 0; padding: 0 0.6em; font-size: 0.78em; line-height: 1.4; color: var(--up-muted); white-space: pre-line; }
.up-footnote { padding: 0 0.47em; }
.up-placeholder { padding: 1.2em 0; }

.up-form-row { display: flex; align-items: center; justify-content: space-between; gap: 1em; min-height: 2.7em; padding: 0.45em 0; }
.up-form-row__texts { flex: 1; min-width: 0; }
.up-form-row__label { margin: 0; font-size: 0.92em; overflow-wrap: anywhere; }
.up-form-row__description { margin: 0.1em 0 0; font-size: 0.78em; color: var(--up-muted); }
.up-form-row__control { display: flex; align-items: center; gap: 0.4em; flex-shrink: 0; }
.up-form-row__value { color: var(--up-muted); font-size: 0.92em; text-align: right; }
.up-form-row--off .up-form-row__label { color: var(--up-dim); }
.up-form-row:has(select:disabled) .up-form-row__label { color: var(--up-dim); }
.up-mark { display: flex; width: 1em; justify-content: center; }
.up-mark svg { width: 0.9em; height: 0.9em; }
.up-mark--on { color: var(--up-ok); }
.up-mark--off { color: var(--up-dim); }

/* -------------------------------- text ------------------------------- */
.up-text { margin: 0; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
.up-text--muted { color: var(--up-muted); font-size: 0.86em; }
.up-text--small { font-size: 0.78em; color: var(--up-muted); }
.up-text--callout, .up-text--warning, .up-text--danger, .up-text--success { font-size: 0.8em; }
.up-text--callout { color: var(--up-muted); }
.up-text--warning { color: #a85f00; }
.up-text--danger { color: var(--up-danger-text); }
.up-text--success { color: var(--up-ok); }

/* ------------------------------ buttons ------------------------------ */
.up-button {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.4em; position: relative;
    padding: 0.36em 0.9em; border-radius: 0.45em; border: none;
    background: transparent; color: var(--up-accent-2); font: inherit; font-size: 0.86em; font-weight: 600;
    cursor: pointer; text-decoration: none; text-align: center; line-height: 1.25; user-select: none; white-space: nowrap;
    box-shadow: inset 0 0 0 1.5px var(--up-accent-fill);
    transition: background 120ms ease, color 120ms ease, filter 120ms ease;
}
.up-button:hover { background: rgba(201, 162, 74, 0.12); }
.up-button:active { background: rgba(201, 162, 74, 0.2); }
.up-button svg, .up-button img { width: 1em; height: 1em; object-fit: contain; }
.up-button--primary { background: var(--up-accent-fill); color: var(--up-accent-ink); }
.up-button--primary:hover { background: var(--up-accent-hover); box-shadow: inset 0 0 0 1.5px var(--up-accent-hover); }
.up-button--primary:active { background: #8c6b24; box-shadow: inset 0 0 0 1.5px #8c6b24; }
.up-button--ghost { background: transparent; box-shadow: none; color: var(--up-accent-2); }
.up-button--ghost:hover { background: rgba(201, 162, 74, 0.1); }
.up-button--danger { background: transparent; color: var(--up-danger-text); box-shadow: inset 0 0 0 1.5px rgba(200, 64, 47, 0.6); }
.up-button--danger:hover { background: rgba(200, 64, 47, 0.08); }
.up-button--destructive { color: var(--up-danger-text); }
.up-button--icon { padding: 0.4em; }
.up-button--wide { width: 100%; padding-block: 0.55em; }
.up-button[aria-disabled="true"], .up-button:disabled { opacity: 0.4; cursor: not-allowed; }
.up-button[aria-disabled="true"]:hover, .up-button:disabled:hover { background: transparent; }
.up-button--primary[aria-disabled="true"]:hover { background: var(--up-accent-fill); }

/* Full-width row that opens something, with a chevron (or an arrow for external links). */
.up-button.up-link-row {
    display: flex; width: 100%; justify-content: space-between; padding: 0.75em 0; border-radius: 0; background: none; box-shadow: none;
    color: var(--up-text); font-size: 0.92em; font-weight: 400; text-align: left;
}
.up-button.up-link-row::after { content: "›"; color: var(--up-dim); font-size: 1.3em; line-height: 0.8; }
.up-button.up-link-row--external::after { content: "↗"; font-size: 1em; line-height: 1; }
.up-button.up-link-row:hover { background: none; color: var(--up-accent-2); }

.up-tooltip {
    position: absolute; top: 50%; transform: translateY(-50%); white-space: nowrap; pointer-events: none; z-index: 5;
    background: rgba(43, 36, 24, 0.95); color: #fbf7ee; border: 1px solid rgba(43, 36, 24, 0.95);
    box-shadow: 0 0.3em 1em rgba(0, 0, 0, 0.35);
    padding: 0.35em 0.65em; border-radius: 0.5em; font-size: 0.75em; font-weight: 500; opacity: 0; transition: opacity 150ms ease;
}
.up-tooltip--left { right: calc(100% + 0.6em); }
.up-tooltip--right { left: calc(100% + 0.6em); }
.up-tooltip--top { top: auto; bottom: calc(100% + 0.5em); left: 50%; transform: translateX(-50%); }
:hover > .up-tooltip { opacity: 1; transition-delay: 250ms; }

/* ------------------------------- fields ------------------------------ */
.up-input {
    width: 100%; padding: 0.4em 0.65em; border-radius: 0.45em; border: 1px solid var(--up-hairline);
    background: var(--up-field); color: var(--up-text); font: inherit; font-size: 0.9em; outline: none; resize: none;
    color-scheme: light; transition: border-color 150ms ease, box-shadow 150ms ease, background 150ms ease;
}
.up-input:hover:not(:disabled):not(:focus) { border-color: var(--up-accent-fill); }
.up-input:focus { border-color: var(--up-accent-fill); box-shadow: 0 0 0 0.2em rgba(201, 162, 74, 0.25); }
.up-input::placeholder { color: var(--up-dim); }
.up-input:disabled { opacity: 0.45; cursor: not-allowed; }
textarea.up-input { line-height: 1.5; }
.up-input--valid { border-color: var(--up-ok) !important; box-shadow: 0 0 0 0.2em rgba(46, 139, 69, 0.2) !important; }
.up-input--invalid { border-color: var(--up-danger) !important; box-shadow: 0 0 0 0.2em rgba(200, 64, 47, 0.2) !important; }
.up-pin { display: flex; gap: 0.45em; }
.up-input--pin {
    width: 2em; height: 2.3em; padding: 0; text-align: center; font-size: 1.15em; font-weight: 500;
    font-variant-numeric: tabular-nums; border-radius: 0.45em;
}
.up-field-label { margin: 0; font-size: 0.75em; font-weight: 500; color: var(--up-muted); text-transform: uppercase; letter-spacing: 0.03em; }

/* ------------------------------ switches ----------------------------- */
.up-switch {
    display: flex; align-items: center; justify-content: space-between; gap: 1em; position: relative;
    min-height: 2.7em; padding: 0.45em 0; cursor: pointer; user-select: none;
}
.up-switch__texts { min-width: 0; }
.up-switch__label { margin: 0; font-size: 0.92em; }
.up-switch__description { margin: 0.1em 0 0; font-size: 0.78em; color: var(--up-muted); }
.up-switch__track {
    width: 2.2em; height: 1.3em; border-radius: 1em; background: rgba(43, 36, 24, 0.18); position: relative; flex-shrink: 0;
    transition: background 200ms ease;
}
.up-switch__track::after {
    content: ""; position: absolute; top: 0.1em; left: 0.1em; width: 1.1em; height: 1.1em; border-radius: 50%;
    background: #f4ecdb; box-shadow: 0 0.06em 0.2em rgba(60, 40, 10, 0.3);
    transition: transform 250ms var(--up-ease);
}
.up-switch[aria-checked="true"] .up-switch__track { background: var(--up-accent-fill); }
.up-switch[aria-checked="true"] .up-switch__track::after { transform: translateX(0.9em); }
.up-switch[aria-disabled="true"] { cursor: not-allowed; }
.up-switch[aria-disabled="true"] .up-switch__track, .up-switch[aria-disabled="true"] .up-switch__texts { opacity: 0.45; }

/* ----------------------------- segmented ----------------------------- */
.up-seg { display: flex; flex-wrap: wrap; gap: 0.1em; padding: 0.12em; border-radius: 0.5em; background: var(--up-fill); }
.up-seg__opt {
    flex: 1 1 auto; padding: 0.3em 0.85em; border: none; border-radius: 0.4em; background: transparent;
    color: var(--up-text); font: inherit; font-size: 0.84em; cursor: pointer; white-space: nowrap;
    transition: background 150ms ease;
}
.up-seg__opt[aria-checked="true"] { background: var(--up-field); color: var(--up-accent-2); font-weight: 600; box-shadow: inset 0 0 0 1px var(--up-hairline), 0 0.06em 0.2em rgba(120, 90, 30, 0.15); }
.up-seg__opt:disabled { opacity: 0.3; cursor: not-allowed; }
.up-seg__opt[aria-checked="true"]:disabled { opacity: 0.75; }

select.up-input { cursor: pointer; }
select.up-input option { background: #efe6d2; color: var(--up-text); }
/* Pop-up button: rounded, compact, with the up/down chevrons of macOS menus. */
select.up-popup {
    width: auto; min-width: 10em; padding: 0.32em 2em 0.32em 0.75em; border-radius: 0.45em; border: 1px solid var(--up-hairline);
    font-size: 0.86em; background-color: var(--up-field); box-shadow: none;
    appearance: none; -webkit-appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 14'%3E%3Cpath d='M2 5l3-3 3 3M2 9l3 3 3-3' fill='none' stroke='%239c7621' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 0.65em center; background-size: 0.55em auto;
}
select.up-popup:hover:not(:disabled) { border-color: var(--up-accent-fill); }

/* ---------------------------- data display --------------------------- */
.up-chip { display: inline-flex; align-items: center; gap: 0.3em; white-space: nowrap; font-size: 0.78em; color: var(--up-muted); }
.up-chip svg { width: 0.95em; height: 0.95em; }
.up-chip--ok { color: var(--up-ok); }
.up-chip--info { color: var(--up-info-text); }
.up-chip--warn { color: #a85f00; }
.up-chip--danger { color: var(--up-danger-text); }
.up-chip--accent { color: var(--up-accent-2); }
.up-empty { padding: 1.6em 1em; text-align: center; color: var(--up-muted); font-size: 0.9em; }

/* ------------------------------ event log ---------------------------- */
.up-section__body > .up-event-log { margin: 0 !important; }
.up-event-log { display: flex; flex-direction: column; }
.up-event-log__row { display: grid; grid-template-columns: 11.5em minmax(0, 1fr); gap: 1em; padding: 0.6em 0; font-size: 0.85em; }
.up-event-log__row + .up-event-log__row { border-top: 1px solid var(--up-line); }
.up-event-log__row--warning { color: var(--up-danger-text); }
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
    width: 1.3em; height: 1.3em; border-radius: 50%; border: none; background: rgba(43, 36, 24, 0.08); color: var(--up-muted);
    cursor: pointer; font: inherit; font-weight: 700; padding: 0; line-height: 1; display: inline-flex; align-items: center; justify-content: center;
}
.up-members__remove:hover { background: var(--up-danger); color: #fff; }
.up-members__empty { color: var(--up-dim); font-size: 0.85em; padding: 0.2em; }

/* -------------------------------- sync ------------------------------- */
/* The sync page fills the page height: the padlock list scrolls inside its card, the Apply button stays visible. */
.up-main--fill { overflow: hidden; }
.up-sync { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 21em; gap: 1.2em; }
.up-sync__side { display: flex; flex-direction: column; gap: 1em; min-height: 0; }
.up-sync__zones { flex: 1; min-height: 0; }
.up-sync__zones > .up-section__body { flex: 1; min-height: 0; }
.up-sync__list { flex: 1; min-height: 4em; overflow-y: auto; display: flex; flex-direction: column; margin: 0 -0.85em !important; }
.up-sync__list > * { flex-shrink: 0; }
.up-zone-row {
    display: flex; align-items: center; gap: 0.75em; width: 100%; padding: 0.55em 0.85em; position: relative;
    background: transparent; border: none; color: var(--up-text); font: inherit; font-size: 0.9em;
    text-align: left; cursor: pointer; transition: background 120ms ease;
}
.up-zone-row + .up-zone-row::before {
    content: ""; position: absolute; top: 0; left: 2.9em; right: 0; height: 1px; background: var(--up-line);
}
.up-zone-row:hover:not(:disabled), .up-zone-row--hover { background: rgba(180, 138, 44, 0.07); }
.up-zone-row:active:not(:disabled) { background: rgba(180, 138, 44, 0.12); }
.up-zone-row__tick {
    width: 1.3em; height: 1.3em; border-radius: 50%; border: 1.5px solid var(--up-line-strong); flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; color: var(--up-accent-ink);
    transition: background 150ms ease, border-color 150ms ease;
}
.up-zone-row__tick svg { width: 0.7em; height: 0.7em; opacity: 0; transform: scale(0.6); transition: opacity 150ms ease, transform 200ms var(--up-ease); }
.up-zone-row__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-zone-row--selected { background: rgba(216, 178, 96, 0.14); }
.up-zone-row--selected .up-zone-row__tick { background: var(--up-accent-fill); border-color: var(--up-accent-fill); }
.up-zone-row--selected .up-zone-row__tick svg { opacity: 1; transform: none; }
.up-zone-row:disabled { opacity: 0.45; cursor: not-allowed; }

.up-stage { pointer-events: none; border: 1px solid var(--up-hairline); border-radius: 1.2em; z-index: 11; }
.up-zone {
    position: fixed; z-index: 12; padding: 0; border: 2px dashed rgba(235, 187, 106, 0.85); border-radius: 0.35em;
    background: rgba(216, 178, 96, 0.14); cursor: pointer; transition: background 120ms ease, box-shadow 120ms ease, border-color 120ms ease;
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
.up-zone--current { outline: 2px dotted #8a6a24; outline-offset: 3px; }
.up-legend { display: flex; flex-wrap: wrap; gap: 0.5em 1em; }
.up-sync__zones .up-legend { margin-top: 0 !important; padding-top: 0.65em; border-top: 1px solid var(--up-line); }
.up-legend__item { display: flex; align-items: center; gap: 0.45em; font-size: 0.78em; color: var(--up-muted); }
.up-legend__swatch { width: 1.1em; height: 1.1em; position: static; cursor: default; flex-shrink: 0; }

/* ------------------------------- toasts ------------------------------ */
.up-toasts { position: fixed; top: 1vh; right: 1vw; display: flex; flex-direction: column; gap: 0.5em; z-index: 100001; width: min(380px, 80vw); }
.up-toast {
    display: flex; gap: 0.65em; align-items: flex-start; padding: 0.8em 1em; border-radius: 16px; cursor: pointer;
    background: rgba(232, 221, 197, 0.96); color: var(--up-text);
    -webkit-backdrop-filter: blur(24px) saturate(180%); backdrop-filter: blur(24px) saturate(180%);
    box-shadow: 0 10px 30px rgba(60, 40, 10, 0.25); border: 1px solid var(--up-hairline);
    font-family: var(--up-ui-font); font-size: 15px; -webkit-font-smoothing: antialiased;
    animation: up-toast-in 380ms var(--up-ease);
}
.up-toast::before { content: ""; width: 0.55em; height: 0.55em; margin-top: 0.42em; border-radius: 50%; flex-shrink: 0; background: var(--up-accent); }
.up-toast--success::before { background: var(--up-ok); }
.up-toast--error::before { background: var(--up-danger); }
.up-toast--warning::before { background: var(--up-warn); }
.up-toast:has(.up-toast__spinner)::before { display: none; }
.up-toast__title { font-weight: 600; margin: 0 0 0.15em; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; color: rgba(43, 36, 24, 0.8); }
.up-toast__spinner {
    width: 1.1em; height: 1.1em; flex-shrink: 0; margin-top: 0.15em; border-radius: 50%;
    border: 2.5px solid rgba(180, 138, 44, 0.2); border-top-color: var(--up-accent); animation: up-spin 800ms linear infinite;
}

/* ------------------------------- modal ------------------------------- */
/* A light parchment card framed by gold corner brackets, over the dark UI. */
.up-modal-overlay {
    position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; padding: 20px;
    background: rgba(8, 6, 3, 0.55); font-family: var(--up-ui-font); color: #2b2418; -webkit-font-smoothing: antialiased;
    animation: up-fade-in 200ms ease-out;
}
.up-modal {
    --up-modal-gold: var(--up-accent-fill);
    position: relative; width: 100%; max-width: 560px; overflow: hidden; border-radius: 16px; outline: none;
    background: #e8ddc5; color: #2b2418; border: 1px solid var(--up-hairline);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55);
    animation: up-modal-in 320ms var(--up-ease);
}
.up-modal__frame, .up-modal__frame::after { position: absolute; pointer-events: none; }
.up-modal__frame { inset: 10px; }
.up-modal__frame::after { content: ""; inset: 6px; opacity: 0.55; }
.up-modal__frame, .up-modal__frame::after {
    --len: 56px;
    background:
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) left top / var(--len) 1.5px,
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) left top / 1.5px var(--len),
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) right top / var(--len) 1.5px,
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) right top / 1.5px var(--len),
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) left bottom / var(--len) 1.5px,
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) left bottom / 1.5px var(--len),
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) right bottom / var(--len) 1.5px,
        linear-gradient(var(--up-modal-gold), var(--up-modal-gold)) right bottom / 1.5px var(--len);
    background-repeat: no-repeat;
}
.up-modal__frame::after { --len: 36px; }
.up-modal__head { position: relative; display: flex; align-items: center; gap: 12px; padding: 28px 36px 6px; }
.up-modal__title { font-family: var(--up-display-font); font-size: 26px; font-weight: 600; letter-spacing: 0.01em; color: var(--up-accent); line-height: 1.15; }
.up-modal__mark { width: 44px; height: 44px; object-fit: contain; flex-shrink: 0; }
.up-modal__body {
    position: relative; display: flex; flex-direction: column; gap: 12px; max-height: 65vh; overflow-y: auto;
    padding: 10px 36px 22px; font-size: 16px; line-height: 1.55; color: #3a3124;
}
.up-modal__body p { margin: 0; }
.up-modal__body h3 { font-family: var(--up-display-font); font-size: 18px; font-weight: 600; color: var(--up-accent); }
.up-modal__body::-webkit-scrollbar-thumb { background: rgba(180, 138, 44, 0.35); }
.up-modal__warning { font-weight: 600; color: #a8321f; background: rgba(168, 50, 31, 0.08); border-radius: 10px; padding: 12px 14px; }
.up-modal__foot { position: relative; display: flex; justify-content: flex-end; gap: 12px; padding: 4px 36px 30px; }
.up-modal .up-button {
    font-size: 16px; font-weight: 600; padding: 9px 22px; border-radius: 8px; gap: 0.5em;
    background: transparent; color: var(--up-accent-2); border: 1.5px solid var(--up-modal-gold); box-shadow: none;
    transition: background 150ms ease, border-color 150ms ease, color 150ms ease;
}
.up-modal .up-button:hover { background: rgba(201, 162, 74, 0.12); }
.up-modal .up-button:active { background: rgba(201, 162, 74, 0.2); filter: none; }
.up-modal .up-button--primary { background: var(--up-modal-gold); color: #fff; }
.up-modal .up-button--primary:hover { background: var(--up-accent-hover); border-color: var(--up-accent-hover); }
.up-modal .up-button--primary:active { background: #8c6b24; border-color: #8c6b24; }
.up-modal .up-button svg { width: 0.95em; height: 0.95em; }
.up-modal .up-input { font-size: 16px; background: var(--up-field); color: #2b2418; border: 1px solid var(--up-hairline); color-scheme: light; }
.up-modal .up-input:hover:not(:disabled):not(:focus) { background: var(--up-field); border-color: var(--up-modal-gold); }
.up-modal .up-input::placeholder { color: #a39780; }
.up-modal :focus-visible { outline-color: var(--up-modal-gold); }

/* ----------------------------- chat notes ---------------------------- */
.up-local { background: rgba(216, 178, 96, 0.12); border-radius: 0.5em; padding: 0.3em 0.6em; margin: 0.2em 0; }
.up-local__action { display: inline-flex; margin: 0.3em 0.4em 0 0; padding: 0.25em 0.85em; font-size: 0.9em; border-radius: 1em; }

@keyframes up-toast-in { from { opacity: 0; transform: translateY(-12px) scale(0.97); } to { opacity: 1; transform: none; } }
@keyframes up-modal-in { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }
@keyframes up-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes up-spin { to { transform: rotate(360deg); } }
@keyframes up-pulse { 50% { outline-color: rgba(138, 106, 36, 0.25); } }
.up-zone--current { animation: up-pulse 1.2s ease-in-out infinite; }

@media (prefers-reduced-motion: reduce) {
    .up-toast, .up-modal { animation: up-fade-in 200ms ease-out; }
    .up-toast__spinner { animation-duration: 2400ms; }
    .up-zone--current { animation: none; }
    .up-switch__track::after { transition: none; }
    .up-button:active, .up-iconbtn:active, .up-nav__item:active, .up-seg__opt:active { transform: none; }
}
@media (prefers-reduced-transparency: reduce) {
    .up-toast { background: #e8ddc5; -webkit-backdrop-filter: none; backdrop-filter: none; }
}
@media (prefers-contrast: more) {
    :root { --up-hairline: #9c7621; --up-line: rgba(156, 118, 33, 0.6); --up-muted: rgba(43, 36, 24, 0.85); }
    .up-seg { border: 1px solid #9c7621; }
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
