/** Stylesheet of every SDK widget, injected once. Colors are CSS variables so a mod can retheme. */

const STYLE_ID = "up-sdk-styles";

const CSS = `
:root {
    --up-accent: #8a5a1c;
    --up-accent-hover: #6e4714;
    --up-accent-soft: #fbf3e4;
    --up-gold: #d4a64a;
    --up-text: #1c1917;
    --up-muted: #6b6257;
    --up-surface: #ffffff;
    --up-surface-alt: #f5f1ea;
    --up-border: #2b2118;
    --up-disabled: #d6d0c7;
}
.up-el { box-sizing: border-box; font-family: var(--up-font, sans-serif); color: var(--up-text); z-index: 10; }
.up-el *, .up-el *::before, .up-el *::after { box-sizing: border-box; }

.up-title { margin: 0; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 85%; }

.up-button {
    display: flex; align-items: center; justify-content: center; gap: 0.4em; position: relative;
    background: var(--up-surface); color: var(--up-text); border: 2px solid var(--up-border); border-radius: 6px;
    cursor: pointer; text-decoration: none; text-align: center; line-height: 1.15; user-select: none;
    transition: background 120ms ease, transform 80ms ease;
}
.up-button:hover { background: var(--up-surface-alt); }
.up-button:active { transform: scale(0.98); }
.up-button--filled { background: linear-gradient(180deg, #a3712c, var(--up-accent)); color: #fff; border-color: var(--up-accent-hover); }
.up-button--filled:hover { background: linear-gradient(180deg, var(--up-accent), var(--up-accent-hover)); }
.up-button__icon { display: flex; align-items: center; justify-content: center; height: 70%; aspect-ratio: 1 / 1; flex-shrink: 0; }
.up-button__icon > img, .up-button__icon > svg { width: 100%; height: 100%; object-fit: contain; }
.up-button--icon-only .up-button__icon { height: 80%; }
.up-disabled, .up-button[aria-disabled="true"] {
    background: var(--up-disabled) !important; color: var(--up-muted) !important; border-color: var(--up-disabled) !important;
    cursor: not-allowed !important; transform: none !important;
}

.up-tooltip {
    position: absolute; top: 50%; transform: translateY(-50%); white-space: nowrap; pointer-events: none;
    background: var(--up-border); color: #fff; padding: 0.3em 0.6em; border-radius: 4px; font-size: 0.6em;
    opacity: 0; transition: opacity 120ms ease;
}
.up-tooltip--left { right: calc(100% + 0.5em); }
.up-tooltip--right { left: calc(100% + 0.5em); }
.up-button:hover .up-tooltip, .up-checkbox:hover .up-tooltip { opacity: 1; }

.up-text { margin: 0; line-height: 1.3; white-space: pre-line; overflow-wrap: anywhere; }
.up-text--panel { background: var(--up-surface); border-left: 4px solid var(--up-gold); border-radius: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.15); }
.up-text--bordered { border: 2px solid var(--up-border); border-radius: 4px; }

.up-input {
    background: var(--up-surface); color: var(--up-text); border: 2px solid var(--up-border); border-radius: 4px;
    font: inherit; outline: none; resize: none;
}
.up-input:focus { border-color: var(--up-accent); }
.up-input::placeholder { color: var(--up-muted); }
.up-input--pin { text-align: center; font-weight: bold; }

.up-checkbox { display: flex; align-items: center; gap: 0.5em; cursor: pointer; position: relative; user-select: none; }
.up-checkbox__box {
    width: 1.6em; height: 1.6em; flex-shrink: 0; border: 2px solid var(--up-border); border-radius: 4px;
    background: var(--up-surface); display: flex; align-items: center; justify-content: center;
}
.up-checkbox--checked .up-checkbox__box { background: var(--up-accent); border-color: var(--up-accent); }
.up-checkbox--checked .up-checkbox__box::after { content: ""; width: 0.45em; height: 0.85em; border: solid #fff; border-width: 0 0.18em 0.18em 0; transform: rotate(45deg) translate(-0.05em, -0.08em); }
.up-checkbox.up-disabled { background: none !important; }
.up-checkbox.up-disabled .up-checkbox__box { background: var(--up-disabled); border-color: var(--up-disabled); }

.up-stepper {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5em;
    background: var(--up-surface); border: 2px solid var(--up-border); border-radius: 6px; padding: 0 0.3em;
}
.up-stepper__label { flex: 1; text-align: center; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-stepper__arrow {
    height: 75%; aspect-ratio: 1 / 1; border: none; border-radius: 4px; cursor: pointer;
    background: var(--up-surface-alt) center / 70% no-repeat;
}
.up-stepper__arrow:hover { background-color: var(--up-accent-soft); }
.up-stepper__arrow:disabled { opacity: 0.35; cursor: not-allowed; }
.up-stepper__arrow--back { background-image: url("Icons/Prev.png"); }
.up-stepper__arrow--next { background-image: url("Icons/Next.png"); }

.up-local { background: var(--up-accent-soft); border-left: 3px solid var(--up-accent); padding: 0.2em 0.5em; margin: 0.15em 0; }
.up-local__action { display: inline-flex; margin: 0.3em 0.4em 0 0; padding: 0.2em 0.8em; font-size: 0.9em; }

.up-event-log { display: flex; flex-direction: column; gap: 0.25em; font-size: 0.7em; }
.up-event-log__row {
    display: flex; gap: 1em; padding: 0.3em 0.6em; background: var(--up-surface);
    border-left: 4px solid var(--up-gold); border-radius: 4px;
}
.up-event-log__row--warning { border-left-color: #b3261e; background: #fbeaea; }
.up-event-log__time { color: var(--up-muted); white-space: nowrap; flex-shrink: 0; }

.up-tabs { display: flex; }
.up-tabs__tab {
    flex: 1; cursor: pointer; background: none; border: none; color: var(--up-text); font: inherit;
    padding: 0.25em; border-bottom: 3px solid var(--up-disabled);
}
.up-tabs__tab:hover { background: var(--up-surface-alt); }
.up-tabs__tab[aria-selected="true"] { font-weight: bold; border-bottom-color: var(--up-gold); }

.up-container--scroll-y { overflow-y: auto; overflow-x: hidden; }
.up-container--scroll-x { overflow-x: auto; overflow-y: hidden; }
.up-container--scroll-both { overflow: auto; }

.up-card {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5em;
    border: 2px solid var(--up-border); border-radius: 0.4em; background: var(--up-surface); padding: 0.4em 0.6em;
}
.up-card__label { margin: 0; font-size: 0.55em; color: var(--up-muted); }
.up-card__value { margin: 0; font-weight: bold; }
.up-card__icon { height: 1.4em; width: 1.4em; color: var(--up-accent); }

.up-toasts { position: fixed; top: 1vh; right: 1vw; display: flex; flex-direction: column; gap: 0.5em; z-index: 100001; width: min(380px, 80vw); }
.up-toast {
    display: flex; gap: 0.6em; align-items: flex-start; padding: 0.7em 0.9em; border-radius: 8px; cursor: pointer;
    background: var(--up-surface); color: var(--up-text); box-shadow: 0 6px 18px rgba(0,0,0,0.25);
    border-left: 5px solid var(--up-accent); font-family: var(--up-font, sans-serif); font-size: 15px;
    animation: up-toast-in 160ms ease-out;
}
.up-toast--success { border-left-color: #15803d; }
.up-toast--error { border-left-color: #b91c1c; }
.up-toast--warning { border-left-color: #b45309; }
.up-toast__title { font-weight: bold; margin: 0 0 0.15em; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; }
.up-toast__spinner {
    width: 1.1em; height: 1.1em; flex-shrink: 0; margin-top: 0.15em; border-radius: 50%;
    border: 3px solid var(--up-disabled); border-top-color: var(--up-accent); animation: up-spin 800ms linear infinite;
}
@keyframes up-toast-in { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
@keyframes up-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
    .up-toast { animation: none; }
    .up-toast__spinner { animation-duration: 2400ms; }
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
