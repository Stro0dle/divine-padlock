/**
 * Stylesheet of every SDK widget, injected once. Dark "forge" theme: bronze accents on warm
 * charcoal panels. Colors are CSS variables so a mod can retheme.
 *
 * Sizes are in `em`: a screen's shell sets its font size from the canvas, so the whole layout
 * scales with BC's canvas.
 */

const STYLE_ID = "up-sdk-styles";

const CSS = `
:root {
    --up-ui-font: "Segoe UI", "Inter", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
    --up-panel: #1a1410;
    --up-card: #221a14;
    --up-card-2: #2b2119;
    --up-field: #140f0b;
    --up-line: #3a2d22;
    --up-line-strong: #54412f;
    --up-text: #f4ebe0;
    --up-muted: #b8a795;
    --up-dim: #85735f;
    --up-accent: #c98a3d;
    --up-accent-2: #ebbb6a;
    --up-accent-ink: #1b120a;
    --up-accent-soft: rgba(201, 138, 61, 0.16);
    --up-ok: #7cc47f;
    --up-info: #73aee0;
    --up-warn: #f0b46a;
    --up-danger: #e8786b;
}
.up-el { box-sizing: border-box; font-family: var(--up-ui-font); color: var(--up-text); z-index: 10; }
.up-el *, .up-el *::before, .up-el *::after { box-sizing: border-box; }
.up-el svg { flex-shrink: 0; }
.up-el[hidden], .up-el [hidden] { display: none !important; }
.up-el ::-webkit-scrollbar { width: 0.5em; height: 0.5em; }
.up-el ::-webkit-scrollbar-thumb { background: var(--up-line-strong); border-radius: 1em; }
.up-el ::-webkit-scrollbar-track { background: transparent; }

/* ------------------------------- shell ------------------------------- */
.up-shell { display: flex; flex-direction: column; padding: 1.1em 1.4em 1.2em; line-height: 1.4; }
.up-shell__header {
    display: flex; align-items: center; justify-content: space-between; gap: 1em;
    padding-bottom: 0.85em; border-bottom: 1px solid var(--up-line);
}
.up-brand { display: flex; align-items: center; gap: 0.85em; min-width: 0; }
.up-brand__mark {
    width: 2.6em; height: 2.6em; border-radius: 0.8em; display: flex; align-items: center; justify-content: center;
    background: linear-gradient(135deg, var(--up-accent-2), #a3642a); color: var(--up-accent-ink);
    box-shadow: 0 0.3em 1em rgba(201, 138, 61, 0.35);
}
.up-brand__mark svg { width: 1.45em; height: 1.45em; }
.up-brand__texts { min-width: 0; }
.up-brand__title { margin: 0; font-size: 1.45em; font-weight: 700; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.up-brand__subtitle { margin: 0; font-size: 0.82em; color: var(--up-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.up-shell__body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1em; margin-top: 1em; }
.up-shell__body--nav { display: grid; grid-template-columns: 14.5em minmax(0, 1fr); gap: 1.2em; }

.up-iconbtn {
    width: 2.5em; height: 2.5em; border-radius: 50%; border: 1px solid var(--up-line-strong); background: var(--up-card);
    color: var(--up-text); display: flex; align-items: center; justify-content: center; cursor: pointer; position: relative;
    transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.up-iconbtn:hover { border-color: var(--up-accent); color: var(--up-accent-2); }
.up-iconbtn svg { width: 1.2em; height: 1.2em; }

/* -------------------------------- nav -------------------------------- */
.up-nav {
    display: flex; flex-direction: column; gap: 0.25em; padding: 0.6em; min-height: 0; overflow-y: auto;
    background: var(--up-panel); border: 1px solid var(--up-line); border-radius: 1em;
}
.up-nav__item {
    display: flex; align-items: center; gap: 0.7em; width: 100%; padding: 0.62em 0.8em; border: none; border-radius: 0.7em;
    background: none; color: var(--up-muted); font: inherit; font-size: 0.95em; text-align: left; cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
}
.up-nav__item svg { width: 1.15em; height: 1.15em; }
.up-nav__item:hover { background: rgba(255, 255, 255, 0.04); color: var(--up-text); }
.up-nav__item[aria-current="page"] {
    background: linear-gradient(90deg, rgba(201, 138, 61, 0.24), rgba(201, 138, 61, 0.05)); color: #fff;
    box-shadow: inset 3px 0 0 var(--up-accent);
}
.up-nav__item[aria-current="page"] svg { color: var(--up-accent-2); }
.up-nav__spacer { flex: 1; }
.up-nav__note { padding: 0.6em 0.8em 0.2em; font-size: 0.75em; color: var(--up-dim); }

.up-column { display: flex; flex-direction: column; gap: 0.9em; min-height: 0; min-width: 0; }
.up-main { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 1em; padding-right: 0.35em; }
.up-footer {
    display: flex; align-items: center; justify-content: flex-end; gap: 0.7em; padding: 0.7em 0.9em;
    background: var(--up-panel); border: 1px solid var(--up-line); border-radius: 0.9em; margin-right: 0.35em;
}
.up-footer__note { margin-right: auto; font-size: 0.8em; color: var(--up-muted); }

/* ------------------------------- layout ------------------------------ */
.up-page-head { display: flex; flex-direction: column; gap: 0.2em; }
.up-page-head__title { margin: 0; font-size: 1.25em; font-weight: 700; }
.up-page-head__text { margin: 0; font-size: 0.85em; color: var(--up-muted); max-width: 52em; }
.up-grid { display: grid; gap: 1em; align-items: start; }
.up-grid--2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.up-grid--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.up-grid--4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.up-row { display: flex; align-items: center; gap: 0.6em; flex-wrap: wrap; }
.up-row--end { justify-content: flex-end; }
.up-stack { display: flex; flex-direction: column; gap: 0.6em; }

.up-section {
    display: flex; flex-direction: column; gap: 0.85em; padding: 1em 1.1em;
    background: var(--up-card); border: 1px solid var(--up-line); border-radius: 1em;
}
.up-section__head { display: flex; align-items: flex-start; gap: 0.75em; }
.up-section__icon {
    width: 2.1em; height: 2.1em; border-radius: 0.6em; display: flex; align-items: center; justify-content: center;
    background: var(--up-accent-soft); color: var(--up-accent-2);
}
.up-section__icon svg { width: 1.15em; height: 1.15em; }
.up-section__texts { flex: 1; min-width: 0; }
.up-section__title { margin: 0; font-size: 1em; font-weight: 700; }
.up-section__description { margin: 0.15em 0 0; font-size: 0.8em; color: var(--up-muted); white-space: pre-line; }
.up-section__aside { margin-left: auto; display: flex; gap: 0.5em; align-items: center; }
.up-section__body { display: flex; flex-direction: column; gap: 0.7em; }

/* -------------------------------- text ------------------------------- */
.up-text { margin: 0; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
.up-text--muted { color: var(--up-muted); font-size: 0.85em; }
.up-text--small { font-size: 0.8em; color: var(--up-muted); }
.up-text--callout, .up-text--warning, .up-text--danger, .up-text--success {
    font-size: 0.85em; padding: 0.65em 0.85em; border-radius: 0.65em; border: 1px solid;
}
.up-text--callout { color: #e9d6bd; background: var(--up-accent-soft); border-color: rgba(201, 138, 61, 0.35); }
.up-text--warning { color: var(--up-warn); background: rgba(240, 180, 106, 0.08); border-color: rgba(240, 180, 106, 0.32); }
.up-text--danger { color: var(--up-danger); background: rgba(232, 120, 107, 0.08); border-color: rgba(232, 120, 107, 0.35); }
.up-text--success { color: var(--up-ok); background: rgba(124, 196, 127, 0.08); border-color: rgba(124, 196, 127, 0.32); }

/* ------------------------------ buttons ------------------------------ */
.up-button {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.5em; position: relative;
    padding: 0.6em 1.1em; border-radius: 0.65em; border: 1px solid var(--up-line-strong);
    background: var(--up-card-2); color: var(--up-text); font: inherit; font-size: 0.9em; font-weight: 600;
    cursor: pointer; text-decoration: none; text-align: center; line-height: 1.2; user-select: none; white-space: nowrap;
    transition: background 120ms ease, border-color 120ms ease, color 120ms ease, filter 120ms ease;
}
.up-button:hover { border-color: var(--up-accent); background: #342819; }
.up-button svg, .up-button img { width: 1.1em; height: 1.1em; object-fit: contain; }
.up-button--primary { background: linear-gradient(180deg, #e3ad5f, #c4843a); color: var(--up-accent-ink); border-color: transparent; }
.up-button--primary:hover { background: linear-gradient(180deg, #edbb6f, #cf8f44); border-color: transparent; }
.up-button--ghost { background: transparent; border-color: transparent; color: var(--up-muted); }
.up-button--ghost:hover { background: rgba(255, 255, 255, 0.05); border-color: transparent; color: var(--up-text); }
.up-button--danger { background: rgba(232, 120, 107, 0.1); border-color: rgba(232, 120, 107, 0.45); color: var(--up-danger); }
.up-button--danger:hover { background: rgba(232, 120, 107, 0.2); border-color: var(--up-danger); }
.up-button--icon { padding: 0.6em; }
.up-button--wide { width: 100%; }
.up-button[aria-disabled="true"], .up-button:disabled {
    opacity: 0.4; cursor: not-allowed; filter: grayscale(0.4);
}
.up-button[aria-disabled="true"]:hover { border-color: var(--up-line-strong); }

.up-tooltip {
    position: absolute; top: 50%; transform: translateY(-50%); white-space: nowrap; pointer-events: none; z-index: 5;
    background: #0d0907; color: var(--up-text); border: 1px solid var(--up-line-strong);
    padding: 0.35em 0.65em; border-radius: 0.45em; font-size: 0.75em; font-weight: 500; opacity: 0; transition: opacity 120ms ease;
}
.up-tooltip--left { right: calc(100% + 0.6em); }
.up-tooltip--right { left: calc(100% + 0.6em); }
.up-tooltip--top { top: auto; bottom: calc(100% + 0.5em); left: 50%; transform: translateX(-50%); }
:hover > .up-tooltip { opacity: 1; }

/* ------------------------------- fields ------------------------------ */
.up-input {
    width: 100%; padding: 0.6em 0.8em; border-radius: 0.6em; border: 1px solid var(--up-line-strong);
    background: var(--up-field); color: var(--up-text); font: inherit; font-size: 0.95em; outline: none; resize: none;
    color-scheme: dark; transition: border-color 120ms ease, box-shadow 120ms ease;
}
.up-input:focus { border-color: var(--up-accent); box-shadow: 0 0 0 3px rgba(201, 138, 61, 0.25); }
.up-input::placeholder { color: var(--up-dim); }
.up-input:disabled { opacity: 0.5; cursor: not-allowed; }
textarea.up-input { line-height: 1.5; }
.up-input--valid { border-color: var(--up-ok) !important; box-shadow: 0 0 0 3px rgba(124, 196, 127, 0.2) !important; }
.up-input--invalid { border-color: var(--up-danger) !important; box-shadow: 0 0 0 3px rgba(232, 120, 107, 0.2) !important; }
.up-pin { display: flex; gap: 0.45em; }
.up-input--pin { width: 2.5em; height: 2.9em; padding: 0; text-align: center; font-size: 1.3em; font-weight: 700; }
.up-field-label { margin: 0; font-size: 0.78em; font-weight: 600; color: var(--up-muted); text-transform: uppercase; letter-spacing: 0.06em; }

/* ------------------------------ switches ----------------------------- */
.up-switch {
    display: flex; align-items: center; justify-content: space-between; gap: 1em; position: relative;
    padding: 0.75em 0.9em; border-radius: 0.75em; background: var(--up-card-2); border: 1px solid var(--up-line);
    cursor: pointer; user-select: none; transition: border-color 120ms ease;
}
.up-switch:hover { border-color: var(--up-line-strong); }
.up-switch:focus-visible { outline: 2px solid var(--up-accent); outline-offset: 2px; }
.up-switch__texts { min-width: 0; }
.up-switch__label { margin: 0; font-size: 0.95em; font-weight: 600; }
.up-switch__description { margin: 0.15em 0 0; font-size: 0.8em; color: var(--up-muted); }
.up-switch__track {
    width: 2.8em; height: 1.6em; border-radius: 1em; background: #3b2e23; position: relative; flex-shrink: 0;
    transition: background 150ms ease;
}
.up-switch__track::after {
    content: ""; position: absolute; top: 0.2em; left: 0.2em; width: 1.2em; height: 1.2em; border-radius: 50%;
    background: #cdbba7; transition: transform 150ms ease, background 150ms ease;
}
.up-switch[aria-checked="true"] .up-switch__track { background: var(--up-accent); }
.up-switch[aria-checked="true"] .up-switch__track::after { transform: translateX(1.2em); background: #fff; }
.up-switch[aria-disabled="true"] { cursor: not-allowed; }
.up-switch[aria-disabled="true"] .up-switch__track { opacity: 0.45; }

/* ----------------------------- segmented ----------------------------- */
.up-seg {
    display: flex; flex-wrap: wrap; gap: 0.3em; padding: 0.3em; border-radius: 0.75em;
    background: var(--up-field); border: 1px solid var(--up-line);
}
.up-seg--vertical { flex-direction: column; }
.up-seg__opt {
    flex: 1 1 auto; padding: 0.5em 0.85em; border: none; border-radius: 0.55em; background: transparent;
    color: var(--up-muted); font: inherit; font-size: 0.88em; font-weight: 600; cursor: pointer; white-space: nowrap;
    transition: background 120ms ease, color 120ms ease;
}
.up-seg--vertical .up-seg__opt { text-align: left; }
.up-seg__opt:hover:not(:disabled) { color: var(--up-text); background: rgba(255, 255, 255, 0.05); }
.up-seg__opt[aria-checked="true"] { background: linear-gradient(180deg, #e3ad5f, #c4843a); color: var(--up-accent-ink); }
.up-seg__opt:disabled { opacity: 0.32; cursor: not-allowed; }
.up-seg__opt[aria-checked="true"]:disabled { opacity: 0.75; }

select.up-input { cursor: pointer; }
select.up-input option { background: var(--up-card); color: var(--up-text); }

/* ---------------------------- data display --------------------------- */
.up-chip {
    display: inline-flex; align-items: center; gap: 0.35em; padding: 0.2em 0.65em; border-radius: 1em; white-space: nowrap;
    font-size: 0.75em; font-weight: 600; background: rgba(255, 255, 255, 0.06); color: var(--up-text); border: 1px solid var(--up-line);
}
.up-chip svg { width: 1em; height: 1em; }
.up-chip--ok { color: var(--up-ok); background: rgba(124, 196, 127, 0.12); border-color: rgba(124, 196, 127, 0.35); }
.up-chip--info { color: var(--up-info); background: rgba(115, 174, 224, 0.12); border-color: rgba(115, 174, 224, 0.35); }
.up-chip--warn { color: var(--up-warn); background: rgba(240, 180, 106, 0.12); border-color: rgba(240, 180, 106, 0.35); }
.up-chip--danger { color: var(--up-danger); background: rgba(232, 120, 107, 0.12); border-color: rgba(232, 120, 107, 0.35); }
.up-chip--accent { color: var(--up-accent-2); background: var(--up-accent-soft); border-color: rgba(201, 138, 61, 0.4); }

.up-kv { display: flex; flex-direction: column; }
.up-kv__row { display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: 0.55em 0; border-bottom: 1px dashed var(--up-line); }
.up-kv__row:last-child { border-bottom: none; }
.up-kv__key { color: var(--up-muted); font-size: 0.88em; }
.up-kv__value { font-weight: 600; text-align: right; overflow-wrap: anywhere; }

.up-stat { padding: 0.85em 1em; border-radius: 0.85em; background: var(--up-card); border: 1px solid var(--up-line); display: flex; gap: 0.8em; align-items: center; }
.up-stat__icon { width: 2.2em; height: 2.2em; border-radius: 0.65em; display: flex; align-items: center; justify-content: center; background: var(--up-accent-soft); color: var(--up-accent-2); }
.up-stat__icon svg { width: 1.2em; height: 1.2em; }
.up-stat__label { margin: 0; font-size: 0.72em; color: var(--up-muted); text-transform: uppercase; letter-spacing: 0.07em; }
.up-stat__value { margin: 0; font-size: 1.15em; font-weight: 700; }

.up-checklist { display: flex; flex-direction: column; gap: 0.55em; margin: 0; padding: 0; list-style: none; }
.up-checklist__item { display: flex; gap: 0.7em; align-items: flex-start; font-size: 0.9em; }
.up-checklist__mark {
    width: 1.5em; height: 1.5em; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: rgba(255, 255, 255, 0.06); color: var(--up-dim); margin-top: 0.05em;
}
.up-checklist__mark svg { width: 0.9em; height: 0.9em; }
.up-checklist__item--on .up-checklist__mark { background: rgba(124, 196, 127, 0.16); color: var(--up-ok); }
.up-checklist__item--off { color: var(--up-dim); }

.up-hero {
    display: flex; align-items: center; gap: 1.3em; padding: 1.4em 1.6em; border-radius: 1.2em; border: 1px solid rgba(201, 138, 61, 0.35);
    background: radial-gradient(120% 140% at 0% 0%, rgba(235, 187, 106, 0.22), rgba(201, 138, 61, 0.06) 55%, var(--up-card) 100%);
}
.up-hero__mark {
    width: 4.2em; height: 4.2em; border-radius: 1.1em; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    background: linear-gradient(135deg, var(--up-accent-2), #a3642a); color: var(--up-accent-ink); box-shadow: 0 0.5em 1.6em rgba(201, 138, 61, 0.35);
}
.up-hero__mark svg { width: 2.3em; height: 2.3em; }
.up-hero__title { margin: 0; font-size: 1.6em; font-weight: 800; letter-spacing: -0.01em; }
.up-hero__text { margin: 0.25em 0 0; color: var(--up-muted); font-size: 0.9em; max-width: 46em; }

.up-list { display: flex; flex-direction: column; gap: 0.5em; }
.up-list__row {
    display: flex; align-items: center; gap: 0.9em; padding: 0.7em 0.9em; border-radius: 0.8em;
    background: var(--up-card-2); border: 1px solid var(--up-line);
}
.up-list__texts { flex: 1; min-width: 0; }
.up-list__title { margin: 0; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-list__meta { margin: 0.2em 0 0; display: flex; gap: 0.35em; flex-wrap: wrap; }
.up-empty { padding: 2.2em 1em; text-align: center; color: var(--up-muted); border: 1px dashed var(--up-line-strong); border-radius: 1em; }
.up-empty svg { width: 2.2em; height: 2.2em; color: var(--up-dim); margin-bottom: 0.4em; }

/* ------------------------------ event log ---------------------------- */
.up-event-log { display: flex; flex-direction: column; gap: 0.35em; }
.up-event-log__row {
    display: grid; grid-template-columns: 11.5em minmax(0, 1fr); gap: 1em; padding: 0.55em 0.8em; font-size: 0.85em;
    background: var(--up-card-2); border-radius: 0.6em; border: 1px solid var(--up-line);
}
.up-event-log__row--warning { border-color: rgba(232, 120, 107, 0.45); background: rgba(232, 120, 107, 0.08); }
.up-event-log__time { color: var(--up-muted); font-variant-numeric: tabular-nums; }

/* --------------------------- member numbers -------------------------- */
.up-members { display: flex; flex-direction: column; gap: 0.6em; }
.up-members__chips {
    display: flex; flex-wrap: wrap; align-content: flex-start; gap: 0.4em; min-height: 3.2em; max-height: 11em; overflow-y: auto;
    padding: 0.55em; border-radius: 0.65em; background: var(--up-field); border: 1px dashed var(--up-line-strong);
}
.up-members__chip { display: inline-flex; align-items: center; gap: 0.35em; padding: 0.3em 0.45em 0.3em 0.75em; border-radius: 1em; background: var(--up-card-2); border: 1px solid var(--up-line-strong); font-size: 0.85em; }
.up-members__remove { border: none; background: none; color: var(--up-danger); cursor: pointer; font: inherit; font-weight: 700; padding: 0 0.3em; line-height: 1; }
.up-members__empty { color: var(--up-dim); font-size: 0.85em; padding: 0.2em; }

/* -------------------------------- sync ------------------------------- */
/* The sync page fills the page height: the padlock list scrolls inside its card, the Apply button stays visible. */
.up-main--fill { overflow: hidden; }
.up-sync { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 25.5em; gap: 1.2em; }
.up-sync__side { display: flex; flex-direction: column; gap: 1em; min-height: 0; }
.up-sync__zones { flex: 1; min-height: 0; }
.up-sync__zones > .up-section__body { flex: 1; min-height: 0; }
.up-sync__list { flex: 1; min-height: 4em; overflow-y: auto; display: flex; flex-direction: column; gap: 0.35em; padding-right: 0.25em; }
.up-sync__list > * { flex-shrink: 0; }
.up-zone-row {
    display: flex; align-items: center; gap: 0.75em; width: 100%; padding: 0.55em 0.75em; border-radius: 0.65em;
    background: var(--up-card-2); border: 1px solid var(--up-line); color: var(--up-text); font: inherit; font-size: 0.9em;
    text-align: left; cursor: pointer; transition: border-color 120ms ease, background 120ms ease;
}
.up-zone-row:hover:not(:disabled) { border-color: var(--up-line-strong); }
.up-zone-row__tick {
    width: 1.25em; height: 1.25em; border-radius: 0.35em; border: 1.5px solid var(--up-line-strong); flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; color: var(--up-accent-ink);
}
.up-zone-row__tick svg { width: 0.85em; height: 0.85em; opacity: 0; }
.up-zone-row__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-zone-row--selected { border-color: var(--up-accent-2); background: rgba(235, 187, 106, 0.12); }
.up-zone-row--selected .up-zone-row__tick { background: var(--up-accent-2); border-color: var(--up-accent-2); }
.up-zone-row--selected .up-zone-row__tick svg { opacity: 1; }
.up-zone-row:disabled { opacity: 0.5; cursor: not-allowed; }
.up-zone-row--hover { border-color: var(--up-accent); }

.up-stage { pointer-events: none; border: 1px solid var(--up-line); border-radius: 1.2em; z-index: 11; }
.up-zone {
    position: fixed; z-index: 12; padding: 0; border: 2px dashed rgba(201, 138, 61, 0.9); border-radius: 0.3em;
    background: rgba(201, 138, 61, 0.14); cursor: pointer; transition: background 120ms ease, box-shadow 120ms ease, border-color 120ms ease;
}
.up-zone:hover, .up-zone--hover { background: rgba(235, 187, 106, 0.3); }
.up-zone--synced { border: 2px solid var(--up-info); background: rgba(115, 174, 224, 0.2); }
.up-zone--limited {
    border: 2px solid rgba(232, 120, 107, 0.85); cursor: not-allowed;
    background: repeating-linear-gradient(45deg, rgba(232, 120, 107, 0.3) 0 0.35em, rgba(232, 120, 107, 0.06) 0.35em 0.7em);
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
    display: flex; gap: 0.6em; align-items: flex-start; padding: 0.75em 0.95em; border-radius: 12px; cursor: pointer;
    background: #221a14; color: var(--up-text); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    border: 1px solid var(--up-line-strong); border-left: 4px solid var(--up-accent); font-family: var(--up-ui-font); font-size: 15px;
    animation: up-toast-in 160ms ease-out;
}
.up-toast--success { border-left-color: var(--up-ok); }
.up-toast--error { border-left-color: var(--up-danger); }
.up-toast--warning { border-left-color: var(--up-warn); }
.up-toast__title { font-weight: 700; margin: 0 0 0.15em; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; }
.up-toast__spinner {
    width: 1.1em; height: 1.1em; flex-shrink: 0; margin-top: 0.15em; border-radius: 50%;
    border: 3px solid var(--up-line-strong); border-top-color: var(--up-accent); animation: up-spin 800ms linear infinite;
}

/* ------------------------------- modal ------------------------------- */
.up-modal-overlay {
    position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; padding: 20px;
    background: rgba(8, 6, 4, 0.74); font-family: var(--up-ui-font); color: var(--up-text);
}
.up-modal {
    width: 100%; max-width: 560px; overflow: hidden; border-radius: 16px; outline: none;
    background: #1f1812; border: 1px solid #4a3828; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
}
.up-modal__head { display: flex; align-items: center; gap: 12px; padding: 18px 22px 6px; font-size: 19px; font-weight: 700; }
.up-modal__head::before { content: ""; width: 6px; height: 22px; border-radius: 3px; background: linear-gradient(180deg, var(--up-accent-2), var(--up-accent)); }
.up-modal__body { display: flex; flex-direction: column; gap: 12px; max-height: 65vh; overflow-y: auto; padding: 10px 22px 20px; font-size: 15px; line-height: 1.55; color: #e7dacb; }
.up-modal__body p { margin: 0; }
.up-modal__warning { font-weight: 600; color: var(--up-danger); background: rgba(232, 120, 107, 0.1); border: 1px solid rgba(232, 120, 107, 0.4); border-radius: 10px; padding: 12px 14px; }
.up-modal__foot { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 22px 18px; background: #1a140f; border-top: 1px solid var(--up-line); }
.up-modal .up-button { font-size: 14px; }
.up-modal .up-input { font-size: 16px; }

/* ----------------------------- chat notes ---------------------------- */
.up-local { background: rgba(201, 138, 61, 0.12); border-left: 3px solid #c98a3d; padding: 0.2em 0.5em; margin: 0.15em 0; }
.up-local__action { display: inline-flex; margin: 0.3em 0.4em 0 0; padding: 0.2em 0.8em; font-size: 0.9em; }

@keyframes up-toast-in { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
@keyframes up-spin { to { transform: rotate(360deg); } }
@keyframes up-pulse { 50% { outline-color: rgba(255, 255, 255, 0.25); } }
.up-zone--current { animation: up-pulse 1.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
    .up-toast { animation: none; }
    .up-toast__spinner { animation-duration: 2400ms; }
    .up-zone--current { animation: none; }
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
