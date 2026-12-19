// No backdrop-filter over BC's canvas: it repaints every frame.

const STYLE_ID = "up-sdk-styles";

const CSS = `
:root {
    --up-ui-font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif;
    --up-display-font: "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif;
    --up-ink: #17120b;
    --up-sidebar: #c9bb9c;
    --up-paper: #e6ddca;
    --up-paper-raised: #eee6d4;
    --up-gold: #c09a4c;
    --up-gold-hover: #b08a3e;
    --up-gold-press: #a8823a;
    --up-gold-leaf: #b08a3e;
    --up-gold-track: #9a7632;
    --up-gold-deep: #6e5018;
    --up-thumb: #f7f1e4;
    --up-rubric: #8f2b22;
    --up-verdigris: #3d6a4c;
    --up-slate: #3c526e;
    --up-ochre: #7a520f;
    --up-card: var(--up-paper);
    --up-raised: var(--up-paper-raised);
    --up-text: var(--up-ink);
    --up-muted: color-mix(in srgb, var(--up-ink) 86%, transparent);
    --up-dim: color-mix(in srgb, var(--up-ink) 70%, transparent);
    --up-fill: color-mix(in srgb, var(--up-ink) 8%, transparent);
    --up-fill-2: color-mix(in srgb, var(--up-ink) 5%, transparent);
    --up-fill-hover: color-mix(in srgb, var(--up-ink) 12%, transparent);
    --up-line: color-mix(in srgb, var(--up-ink) 12%, transparent);
    --up-ring: color-mix(in srgb, var(--up-ink) 16%, transparent);
    --up-danger-fill: color-mix(in srgb, var(--up-rubric) 10%, transparent);
    --up-danger-fill-hover: color-mix(in srgb, var(--up-rubric) 16%, transparent);
    --up-accent: var(--up-gold-deep);
    --up-accent-fill: var(--up-gold);
    --up-accent-hover: var(--up-gold-hover);
    --up-accent-press: var(--up-gold-press);
    --up-accent-ink: var(--up-ink);
    --up-frame: var(--up-gold-leaf);
    --up-ok: var(--up-verdigris);
    --up-info-text: var(--up-slate);
    --up-warn: var(--up-ochre);
    --up-warn-text: var(--up-ochre);
    --up-danger: var(--up-rubric);
    --up-danger-text: var(--up-rubric);
    --up-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
    --up-shadow: 0 24px 64px color-mix(in srgb, var(--up-ink) 35%, transparent), 0 4px 16px color-mix(in srgb, var(--up-ink) 18%, transparent);
}
.up-el {
    box-sizing: border-box; font-family: var(--up-ui-font); color: var(--up-text); z-index: 10;
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
}
.up-el *, .up-el *::before, .up-el *::after, .up-modal-overlay *, .up-toasts * { box-sizing: border-box; }
.up-el svg { flex-shrink: 0; }
.up-icon { width: 1em; height: 1em; overflow: visible; }
.up-el[hidden], .up-el [hidden] { display: none !important; }
.up-el ::-webkit-scrollbar { width: 0.45em; height: 0.45em; }
.up-el ::-webkit-scrollbar-thumb { background: var(--up-fill-hover); border-radius: 1em; }
.up-el ::-webkit-scrollbar-track { background: transparent; }
.up-el :focus-visible { outline: 2px solid var(--up-accent-fill); outline-offset: 2px; }
.up-el .up-input:focus-visible, .up-input:focus-visible { outline: none; }

.up-shell { position: relative; display: flex; flex-direction: column; padding: 1em 1.3em 1.1em; line-height: 1.35; }
.up-shell::before, .up-shell::after { content: ""; position: absolute; pointer-events: none; z-index: 30; }
.up-shell::before, .up-shell::after {
    --len: 4.2em;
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
.up-shell__header { display: flex; align-items: center; justify-content: space-between; gap: 1em; }
.up-shell--nav { padding: 0; position: relative; }
.up-shell--nav .up-shell__header { position: absolute; top: 0.9em; right: 1.1em; z-index: 20; }
.up-brand { display: flex; align-items: center; gap: 0.6em; min-width: 0; }
.up-brand__texts { min-width: 0; }
.up-brand__mark { width: 2.4em; height: 2.4em; object-fit: contain; flex-shrink: 0; }
.up-brand__title {
    margin: 0; font-family: var(--up-display-font); font-size: 1.2em; font-weight: 600; line-height: 1.15;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--up-accent);
}
.up-brand__subtitle { margin: 0.1em 0 0; font-size: 0.78em; color: var(--up-muted); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.up-shell__body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1em; margin-top: 0.9em; }
.up-shell__body--nav { display: grid; grid-template-columns: 15em minmax(0, 1fr); gap: 0; margin-top: 0; }
.up-sidebar { display: flex; flex-direction: column; gap: 1.2em; min-height: 0; padding: 1em 0.75em; background: var(--up-sidebar); }
.up-sidebar .up-brand { padding: 0 0.45em; }
.up-sidebar .up-brand__title { white-space: normal; overflow-wrap: anywhere; }
.up-sidebar .up-brand__mark { width: 2.6em; height: 2.6em; }

.up-iconbtn {
    position: relative; display: grid; place-items: center; width: 2.1em; height: 2.1em; padding: 0;
    border: 0; border-radius: 50%; background: var(--up-fill); color: var(--up-muted); font: inherit; cursor: pointer;
    transition: transform 160ms var(--up-ease-out), background-color 150ms ease, color 150ms ease;
}
.up-iconbtn svg { width: 0.85em; height: 0.85em; }
.up-iconbtn:active { transform: scale(0.92); }

.up-nav { display: flex; flex-direction: column; gap: 0.15em; min-height: 0; overflow-y: auto; }
.up-nav__item {
    display: flex; align-items: center; gap: 0.65em; width: 100%; padding: 0.4em 0.6em; border: 0; border-radius: 0.55em;
    background: none; color: var(--up-text); font: inherit; font-size: 0.9em; text-align: left; cursor: pointer;
    transition: background-color 150ms ease;
}
.up-nav__item[aria-current="page"] { background: var(--up-raised); font-weight: 600; box-shadow: 0 1px 3px color-mix(in srgb, var(--up-ink) 16%, transparent); }
.up-nav__glyph { display: flex; width: 1.1em; justify-content: center; color: var(--up-accent); }
.up-nav__glyph svg { width: 0.95em; height: 0.95em; }
.up-nav__spacer { flex: 1; }
.up-nav__note { padding: 0.6em 0.6em 0.2em; font-size: 0.72em; color: var(--up-dim); }

.up-column { display: flex; flex-direction: column; gap: 0.8em; min-height: 0; min-width: 0; padding: 1.05em 1.6em 1em; }
.up-main {
    flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 1.5em; padding: 0.4em 0.4em 1.4em 0;
    -webkit-mask-image: linear-gradient(to bottom, transparent, #000 0.6em, #000 calc(100% - 1.4em), transparent);
    mask-image: linear-gradient(to bottom, transparent, #000 0.6em, #000 calc(100% - 1.4em), transparent);
}
.up-main:not(.up-main--fill) > * { flex-shrink: 0; width: 100%; max-width: 62em; margin-inline: auto; }
.up-footer {
    display: flex; align-items: center; justify-content: flex-end; gap: 0.6em;
    width: 100%; max-width: 62em; margin-left: max(0px, calc((100% - 62.4em) / 2)); padding-top: 0.2em;
}
.up-footer__note { margin-right: auto; font-size: 0.8em; color: var(--up-muted); }

.up-page-head { display: flex; flex-direction: column; gap: 0.2em; padding: 0 0.3em; }
.up-page-head__title { margin: 0; font-size: 1.3em; font-weight: 600; letter-spacing: -0.02em; line-height: 1.2; }
.up-page-head__text { margin: 0; font-size: 0.82em; color: var(--up-muted); }
.up-row { display: flex; align-items: center; gap: 0.6em; flex-wrap: wrap; }
.up-row--end { justify-content: flex-end; }

.up-section { display: flex; flex-direction: column; gap: 0.45em; }
.up-section__head { display: flex; align-items: flex-end; gap: 0.7em; padding: 0 0.3em; min-height: 1.3em; }
.up-section__title { margin: 0; font-size: 0.84em; font-weight: 600; color: var(--up-muted); }
.up-section__aside { margin-left: auto; display: flex; gap: 0.2em; align-items: center; }
.up-section__body { display: flex; flex-direction: column; padding: 0 0.9em; background: var(--up-card); border-radius: 0.8em; }
.up-section__body > :not(.up-switch):not(.up-form-row):not(.up-link-row) { margin: 0.7em 0; }
.up-section__body > :is(.up-button:not(.up-button--wide), .up-seg) { align-self: flex-start; }
.up-section__body > :is(.up-switch, .up-form-row, .up-link-row) + :is(.up-switch, .up-form-row, .up-link-row) { border-top: 1px solid var(--up-line); }
.up-section__description { margin: 0; padding: 0 0.3em; font-size: 0.78em; line-height: 1.4; color: var(--up-muted); white-space: pre-line; }
.up-placeholder { padding: 1.2em 0; }

.up-form-row { display: flex; align-items: center; justify-content: space-between; gap: 1em; min-height: 2.75em; padding: 0.45em 0; }
.up-form-row__texts { flex: 1; min-width: 0; }
.up-form-row__label { margin: 0; font-size: 0.92em; overflow-wrap: anywhere; }
.up-form-row__description { margin: 0.1em 0 0; font-size: 0.78em; color: var(--up-muted); }
.up-form-row__control { display: flex; align-items: center; gap: 0.4em; flex-shrink: 0; }
.up-form-row__value { color: var(--up-muted); font-size: 0.92em; text-align: right; font-variant-numeric: tabular-nums; }
.up-form-row--off .up-form-row__label, .up-form-row:has(select:disabled) .up-form-row__label { color: var(--up-dim); }
.up-mark { display: flex; width: 1em; justify-content: center; }
.up-mark svg { width: 0.9em; height: 0.9em; }
.up-mark--on { color: var(--up-ok); }
.up-mark--off { color: var(--up-dim); }

.up-text { margin: 0; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
.up-text--muted { color: var(--up-muted); font-size: 0.86em; }
.up-text--small { font-size: 0.78em; color: var(--up-muted); }
.up-text--warning { font-size: 0.8em; color: var(--up-warn-text); }

.up-button {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.4em; position: relative;
    padding: 0.42em 0.95em; border: 0; border-radius: 0.55em;
    background: var(--up-fill); color: var(--up-accent); font: inherit; font-size: 0.86em; font-weight: 600;
    cursor: pointer; text-decoration: none; text-align: center; line-height: 1.25; user-select: none; white-space: nowrap;
    transition: transform 160ms var(--up-ease-out), background-color 150ms ease, color 150ms ease;
}
.up-button:active { transform: scale(0.96); }
.up-button svg, .up-button img { width: 1em; height: 1em; object-fit: contain; }
.up-button--primary { background: var(--up-accent-fill); color: var(--up-accent-ink); }
.up-button--primary:active { background: var(--up-accent-press); }
.up-button--ghost { background: transparent; }
.up-button--danger { background: var(--up-danger-fill); color: var(--up-danger-text); }
.up-button--destructive { color: var(--up-danger-text); }
.up-button--icon { padding: 0.45em; }
.up-button--wide { width: 100%; padding-block: 0.6em; }
.up-button[aria-disabled="true"], .up-button:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }

.up-button.up-link-row {
    display: flex; width: 100%; justify-content: space-between; min-height: 2.75em; padding: 0.45em 0; border-radius: 0; background: none;
    color: var(--up-text); font-size: 0.92em; font-weight: 400; text-align: left; transform: none;
}
.up-button.up-link-row::after { content: "›"; color: var(--up-dim); font-size: 1.3em; line-height: 0.8; }
.up-button.up-link-row--external::after { content: "↗"; font-size: 1em; line-height: 1; }

.up-tooltip {
    position: absolute; top: 50%; right: calc(100% + 0.6em); transform: translateY(-50%); z-index: 5;
    padding: 0.35em 0.65em; border-radius: 0.5em; background: var(--up-ink); color: var(--up-paper-raised);
    box-shadow: 0 0.3em 1em color-mix(in srgb, var(--up-ink) 30%, transparent); font-size: 0.75em; font-weight: 500; white-space: nowrap; pointer-events: none;
    opacity: 0; transition: opacity 120ms ease-out;
}

.up-input {
    width: 100%; padding: 0.45em 0.7em; border: 0; border-radius: 0.55em;
    background: var(--up-fill-2); color: var(--up-text); font: inherit; font-size: 0.9em; outline: none; resize: none;
    box-shadow: inset 0 0 0 1px var(--up-line); color-scheme: light;
    transition: box-shadow 150ms ease, background-color 150ms ease;
}
.up-input:focus { background: var(--up-raised); box-shadow: inset 0 0 0 1px var(--up-accent-fill), 0 0 0 3px color-mix(in srgb, var(--up-gold) 30%, transparent); }
.up-input::placeholder { color: var(--up-dim); }
.up-input:disabled { opacity: 0.62; cursor: not-allowed; }
textarea.up-input { line-height: 1.5; }
.up-input--valid { box-shadow: inset 0 0 0 1.5px var(--up-ok) !important; }
.up-input--invalid { box-shadow: inset 0 0 0 1.5px var(--up-danger) !important; }

.up-switch {
    display: flex; align-items: center; justify-content: space-between; gap: 1em; position: relative;
    min-height: 2.75em; padding: 0.45em 0; cursor: pointer; user-select: none;
}
.up-switch__texts { min-width: 0; }
.up-switch__label { margin: 0; font-size: 0.92em; }
.up-switch__description { margin: 0.1em 0 0; font-size: 0.78em; color: var(--up-muted); }
.up-switch__track {
    position: relative; flex-shrink: 0; width: 2.2em; height: 1.3em; border-radius: 1em; background: color-mix(in srgb, var(--up-ink) 20%, transparent);
    transition: background-color 200ms ease;
}
.up-switch__track::after {
    content: ""; position: absolute; top: 0.1em; left: 0.1em; width: 1.1em; height: 1.1em; border-radius: 50%;
    background: var(--up-thumb); box-shadow: 0 1px 3px color-mix(in srgb, var(--up-ink) 30%, transparent);
    transition: transform 220ms var(--up-ease-out);
}
.up-switch[aria-checked="true"] .up-switch__track { background: var(--up-gold-track); }
.up-switch[aria-checked="true"] .up-switch__track::after { transform: translateX(0.9em); }
.up-switch[aria-disabled="true"] { cursor: not-allowed; }
.up-switch[aria-disabled="true"] .up-switch__track, .up-switch[aria-disabled="true"] .up-switch__texts { opacity: 0.62; }

.up-seg { display: flex; flex-wrap: wrap; gap: 0.1em; padding: 0.15em; border-radius: 0.6em; background: var(--up-fill); }
.up-seg__opt {
    flex: 1 1 auto; padding: 0.3em 0.85em; border: 0; border-radius: 0.45em; background: transparent;
    color: var(--up-text); font: inherit; font-size: 0.84em; cursor: pointer; white-space: nowrap;
    transition: background-color 150ms ease;
}
.up-seg__opt[aria-checked="true"] { background: var(--up-raised); font-weight: 600; box-shadow: 0 1px 3px color-mix(in srgb, var(--up-ink) 18%, transparent); }
.up-seg__opt:disabled { opacity: 0.45; cursor: not-allowed; }
.up-seg__opt[aria-checked="true"]:disabled { opacity: 0.75; }

select.up-input { cursor: pointer; }
select.up-input option { background: var(--up-raised); color: var(--up-text); }
select.up-popup {
    width: auto; min-width: 10em; padding: 0.35em 2em 0.35em 0.75em; font-size: 0.86em;
    background-color: var(--up-fill); box-shadow: none; appearance: none; -webkit-appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 14'%3E%3Cpath d='M2 5l3-3 3 3M2 9l3 3 3-3' fill='none' stroke='%236e5018' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 0.65em center; background-size: 0.55em auto;
}

.up-chip { display: inline-flex; align-items: center; gap: 0.3em; white-space: nowrap; font-size: 0.78em; color: var(--up-muted); }
.up-chip svg { width: 0.95em; height: 0.95em; }
.up-chip--info { color: var(--up-info-text); }
.up-chip--danger { color: var(--up-danger-text); }
.up-chip--accent { color: var(--up-accent); }
.up-empty { padding: 1.6em 1em; text-align: center; color: var(--up-muted); font-size: 0.9em; }

.up-section__body > .up-event-log { margin: 0 !important; }
.up-event-log { display: flex; flex-direction: column; }
.up-event-log__row { display: grid; grid-template-columns: 11.5em minmax(0, 1fr); gap: 1em; padding: 0.6em 0; font-size: 0.85em; }
.up-event-log__row + .up-event-log__row { border-top: 1px solid var(--up-line); }
.up-event-log__row--warning { color: var(--up-danger-text); }
.up-event-log__time { color: var(--up-muted); font-variant-numeric: tabular-nums; }

.up-members { display: flex; flex-direction: column; gap: 0.6em; }
.up-members__chips {
    display: flex; flex-wrap: wrap; align-content: flex-start; gap: 0.4em; min-height: 3.2em; max-height: 11em; overflow-y: auto;
    padding: 0.55em; border-radius: 0.6em; background: var(--up-fill-2);
}
.up-members__chip {
    display: inline-flex; align-items: center; gap: 0.3em; padding: 0.25em 0.3em 0.25em 0.6em; border-radius: 0.45em;
    background: var(--up-raised); font-size: 0.85em; font-variant-numeric: tabular-nums; box-shadow: 0 1px 2px color-mix(in srgb, var(--up-ink) 12%, transparent);
}
.up-members__remove {
    display: inline-grid; place-items: center; width: 1.3em; height: 1.3em; padding: 0; border: 0; border-radius: 50%;
    background: var(--up-fill); color: var(--up-muted); font: inherit; font-weight: 700; line-height: 1; cursor: pointer;
    transition: background-color 150ms ease, color 150ms ease;
}
.up-members__empty { color: var(--up-dim); font-size: 0.85em; padding: 0.2em; }

.up-main--fill { overflow: hidden; -webkit-mask-image: none; mask-image: none; }
.up-sync { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 21em; gap: 1.2em; }
.up-sync__side { display: flex; flex-direction: column; gap: 1em; min-height: 0; }
.up-sync__zones { flex: 1; min-height: 0; }
.up-sync__zones > .up-section__body { flex: 1; min-height: 0; }
.up-sync__list { flex: 1; min-height: 4em; overflow-y: auto; display: flex; flex-direction: column; margin: 0 -0.9em !important; }
.up-sync__list > * { flex-shrink: 0; }
.up-zone-row {
    display: flex; align-items: center; gap: 0.75em; width: 100%; padding: 0.55em 0.9em; position: relative;
    background: transparent; border: 0; color: var(--up-text); font: inherit; font-size: 0.9em;
    text-align: left; cursor: pointer; transition: background-color 120ms ease;
}
.up-zone-row + .up-zone-row::before { content: ""; position: absolute; top: 0; left: 2.95em; right: 0; height: 1px; background: var(--up-line); }
.up-zone-row--hover { background: var(--up-fill-2); }
.up-zone-row:active:not(:disabled) { background: var(--up-fill); }
.up-zone-row__tick {
    display: flex; align-items: center; justify-content: center; width: 1.3em; height: 1.3em; flex-shrink: 0;
    border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--up-ink) 40%, transparent); color: var(--up-accent-ink);
    transition: background-color 150ms ease, border-color 150ms ease;
}
.up-zone-row__tick svg { width: 0.7em; height: 0.7em; opacity: 0; transform: scale(0.6); transition: opacity 150ms ease, transform 200ms var(--up-ease-out); }
.up-zone-row__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-zone-row--selected { background: var(--up-fill-2); }
.up-zone-row--selected .up-zone-row__tick { background: var(--up-accent-fill); border-color: var(--up-accent-fill); }
.up-zone-row--selected .up-zone-row__tick svg { opacity: 1; transform: none; }
.up-zone-row:disabled { opacity: 0.6; cursor: not-allowed; }

.up-stage { pointer-events: none; border-radius: 1em; box-shadow: inset 0 0 0 1px var(--up-line); z-index: 11; }
.up-zone {
    position: fixed; z-index: 12; padding: 0; border: 2px dashed rgba(235, 187, 106, 0.85); border-radius: 0.35em;
    background: rgba(216, 178, 96, 0.14); cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease;
}
.up-zone--hover { background: rgba(235, 187, 106, 0.3); }
.up-zone--synced { border: 2px solid #2f6fd6; background: rgba(47, 111, 214, 0.2); }
.up-zone--limited {
    border: 2px solid rgba(200, 64, 47, 0.85); cursor: not-allowed;
    background: repeating-linear-gradient(45deg, rgba(200, 64, 47, 0.3) 0 0.35em, rgba(200, 64, 47, 0.06) 0.35em 0.7em);
}
.up-zone--selected { border: 3px solid #ffd58a; background: rgba(255, 213, 138, 0.45); box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.45); }
.up-zone--current { outline: 2px dotted #8a6a24; outline-offset: 3px; }
.up-legend { display: flex; flex-wrap: wrap; gap: 0.5em 1em; }
.up-sync__zones .up-legend { margin-top: 0 !important; padding-top: 0.65em; border-top: 1px solid var(--up-line); }
.up-legend__item { display: flex; align-items: center; gap: 0.45em; font-size: 0.78em; color: var(--up-muted); }
.up-legend__swatch { width: 1.1em; height: 1.1em; position: static; cursor: default; flex-shrink: 0; }

.up-toasts { position: fixed; top: 1vh; right: 1vw; display: flex; flex-direction: column; gap: 0.5em; z-index: 100001; width: min(380px, 80vw); }
.up-toast {
    display: flex; gap: 0.65em; align-items: flex-start; padding: 0.75em 1em; border-radius: 14px; cursor: pointer;
    background: var(--up-raised); color: var(--up-text);
    box-shadow: inset 0 0 0 0.5px var(--up-ring), 0 8px 24px color-mix(in srgb, var(--up-ink) 25%, transparent);
    font-family: var(--up-ui-font); font-size: 14px; line-height: 1.35; -webkit-font-smoothing: antialiased;
    animation: up-toast-in 260ms var(--up-ease-out);
}
.up-toast::before { content: ""; width: 0.5em; height: 0.5em; margin-top: 0.43em; border-radius: 50%; flex-shrink: 0; background: var(--up-accent); }
.up-toast--success::before { background: var(--up-ok); }
.up-toast--error::before { background: var(--up-danger); }
.up-toast--warning::before { background: var(--up-warn); }
.up-toast:has(.up-toast__spinner)::before { display: none; }
.up-toast__title { margin: 0 0 0.1em; font-weight: 600; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; color: var(--up-muted); }
.up-toast__title + .up-toast__message { font-size: 0.93em; }
.up-toast__spinner {
    width: 1.1em; height: 1.1em; flex-shrink: 0; margin-top: 0.12em; border-radius: 50%;
    border: 2.5px solid var(--up-fill); border-top-color: var(--up-accent); animation: up-spin 700ms linear infinite;
}

.up-modal-overlay {
    position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; padding: 20px;
    background: color-mix(in srgb, var(--up-ink) 45%, transparent); font-family: var(--up-ui-font); color: var(--up-text); -webkit-font-smoothing: antialiased;
    animation: up-fade-in 200ms ease-out;
}
.up-modal {
    position: relative; width: 100%; max-width: 520px; overflow: hidden; border-radius: 20px; outline: none;
    background: var(--up-card); box-shadow: inset 0 0 0 0.5px var(--up-ring), var(--up-shadow);
    animation: up-modal-in 260ms var(--up-ease-out);
}
.up-modal__frame, .up-modal__frame::after { position: absolute; pointer-events: none; }
.up-modal__frame { inset: 10px; }
.up-modal__frame::after { content: ""; inset: 6px; opacity: 0.55; }
.up-modal__frame, .up-modal__frame::after {
    --len: 56px;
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
.up-modal__frame::after { --len: 36px; }
.up-modal__head { position: relative; display: flex; align-items: center; gap: 12px; padding: 26px 32px 6px; }
.up-modal__title { font-size: 19px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.2; }
.up-modal__mark { width: 32px; height: 32px; object-fit: contain; flex-shrink: 0; }
.up-modal__close { margin-left: auto; flex-shrink: 0; align-self: flex-start; font-size: 15px; }
.up-modal__body {
    display: flex; flex-direction: column; gap: 10px; max-height: 65vh; overflow-y: auto;
    position: relative; padding: 6px 32px 20px; font-size: 15px; line-height: 1.5;
    scrollbar-width: thin; scrollbar-color: var(--up-fill-hover) transparent;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.2em), transparent);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 1.2em), transparent);
}
.up-modal__body p { margin: 0; }
.up-modal__body h3 { margin: 6px 0 0; font-size: 15px; font-weight: 600; }
.up-modal__warning { padding: 10px 12px; border-radius: 10px; background: var(--up-danger-fill); color: var(--up-danger-text); font-weight: 600; }
.up-modal__foot { position: relative; display: flex; justify-content: flex-end; gap: 8px; padding: 0 32px 28px; }
.up-modal__foot--wide > .up-button { flex: 1; }
.up-modal .up-button { min-width: 6em; padding: 8px 18px; border-radius: 10px; font-size: 15px; }
.up-modal .up-input { font-size: 15px; }

.up-local { background: color-mix(in srgb, var(--up-gold) 14%, transparent); border-radius: 0.5em; padding: 0.3em 0.6em; margin: 0.2em 0; }
.up-local__action { display: inline-flex; margin: 0.3em 0.4em 0 0; padding: 0.25em 0.85em; font-size: 0.9em; }

@keyframes up-toast-in { from { opacity: 0; transform: translateY(-8px) scale(0.98); } }
@keyframes up-modal-in { from { opacity: 0; transform: scale(0.96); } }
@keyframes up-fade-in { from { opacity: 0; } }
@keyframes up-spin { to { transform: rotate(360deg); } }
@keyframes up-pulse { 50% { outline-color: rgba(138, 106, 36, 0.25); } }
.up-zone--current { animation: up-pulse 1.2s ease-in-out infinite; }

@media (hover: hover) and (pointer: fine) {
    .up-iconbtn:hover { background: var(--up-fill-hover); color: var(--up-text); }
    .up-nav__item:not([aria-current="page"]):hover { background: var(--up-fill-2); }
    .up-button:hover { background: var(--up-fill-hover); }
    .up-button--primary:hover { background: var(--up-accent-hover); }
    .up-button--ghost:hover { background: var(--up-fill-2); }
    .up-button--danger:hover { background: var(--up-danger-fill-hover); }
    .up-button:is([aria-disabled="true"], :disabled):hover { background: var(--up-fill); }
    .up-button--primary:is([aria-disabled="true"], :disabled):hover { background: var(--up-accent-fill); }
    .up-button--ghost:is([aria-disabled="true"], :disabled):hover { background: transparent; }
    .up-button--danger:is([aria-disabled="true"], :disabled):hover { background: var(--up-danger-fill); }
    .up-button.up-link-row:hover { background: none; color: var(--up-accent); }
    .up-input:hover:not(:disabled):not(:focus) { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--up-ink) 30%, transparent); }
    select.up-popup:hover:not(:disabled) { background-color: var(--up-fill-hover); box-shadow: none; }
    .up-seg__opt:not([aria-checked="true"]):not(:disabled):hover { background: var(--up-fill-2); }
    .up-members__remove:hover { background: var(--up-danger); color: var(--up-paper-raised); }
    .up-zone-row:hover:not(:disabled) { background: var(--up-fill-2); }
    .up-zone:hover { background: rgba(235, 187, 106, 0.3); }
    :hover > .up-tooltip { opacity: 1; transition-delay: 300ms; }
}
@media (prefers-reduced-motion: reduce) {
    .up-toast, .up-modal { animation: up-fade-in 200ms ease-out; }
    .up-toast__spinner { animation-duration: 2100ms; }
    .up-zone--current { animation: none; }
    .up-switch__track::after { transition: none; }
    .up-button:active, .up-iconbtn:active { transform: none; }
}
@media (prefers-contrast: more) {
    :root { --up-line: color-mix(in srgb, var(--up-ink) 45%, transparent); --up-ring: color-mix(in srgb, var(--up-ink) 50%, transparent); --up-muted: var(--up-text); }
    .up-section__body, .up-seg, .up-button:not(.up-button--primary):not(.up-link-row) { box-shadow: inset 0 0 0 1px var(--up-line); }
}
`;

export function ensureStyles(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
}
