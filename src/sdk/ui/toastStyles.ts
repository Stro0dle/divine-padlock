export const TOAST_CSS = `
.up-toasts {
    position: fixed; z-index: 100001; display: flex; flex-direction: column; align-items: stretch; gap: 0.6em; pointer-events: none;
    font-family: var(--up-ui-font); -webkit-font-smoothing: antialiased;
}
.up-toast {
    position: relative; display: flex; align-items: center; gap: 0.85em; padding: 0.9em 1.3em 0.9em 0.95em; border-radius: 0.2em;
    background: var(--up-paper); color: var(--up-text); line-height: 1.35; cursor: pointer; pointer-events: auto; transform-origin: 100% 0;
    box-shadow: 0 0.12em 0.25em color-mix(in srgb, var(--up-ink) 25%, transparent), 0 0.6em 1.4em color-mix(in srgb, var(--up-ink) 22%, transparent);
    animation: up-note-in 420ms var(--up-ease-out) both;
}
.up-toast::before, .up-toast::after { content: ""; position: absolute; pointer-events: none; border: 1px solid var(--up-gold-leaf); }
.up-toast::before { inset: 0.3em; }
.up-toast::after { inset: 0.48em; border-color: color-mix(in srgb, var(--up-gold-leaf) 45%, transparent); }
.up-toast--info { --up-seal: var(--up-slate); }
.up-toast--success { --up-seal: var(--up-verdigris); }
.up-toast--warning { --up-seal: var(--up-ochre); }
.up-toast--error { --up-seal: var(--up-rubric); }
.up-toast__seal {
    position: relative; z-index: 1; flex-shrink: 0; width: 2.1em; height: 2.1em; display: flex; align-items: center; justify-content: center;
    border-radius: 50%; background: var(--up-seal); color: var(--up-paper-raised);
    box-shadow: inset 0 0 0 0.15em color-mix(in srgb, var(--up-seal) 70%, #000), inset 0 0 0 0.28em color-mix(in srgb, var(--up-seal) 88%, var(--up-paper)),
        0 0.1em 0.2em color-mix(in srgb, var(--up-ink) 35%, transparent);
    animation: up-seal-stamp 360ms 160ms var(--up-ease-out) both;
}
.up-toast__seal svg { width: 0.9em; height: 0.9em; }
.up-toast__spinner {
    position: relative; z-index: 1; flex-shrink: 0; width: 2.1em; height: 2.1em; border-radius: 50%;
    border: 0.22em solid var(--up-fill); border-top-color: var(--up-gold-deep); animation: up-spin 900ms linear infinite;
}
.up-toast__text { position: relative; z-index: 1; min-width: 0; }
.up-toast__title { margin: 0 0 0.1em; font-family: var(--up-display-font); font-variant: small-caps; letter-spacing: 0.05em; font-size: 1.06em; font-weight: 600; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; color: var(--up-muted); }
.up-toast__title + .up-toast__message { font-size: 0.93em; }
@keyframes up-note-in { from { opacity: 0; transform: translateX(1.5em) rotate(2deg); } }
@keyframes up-seal-stamp { from { opacity: 0; transform: scale(1.7); } }
@media (prefers-reduced-motion: reduce) {
    .up-toast { animation: up-fade-in 200ms ease-out; }
    .up-toast__seal { animation: none; }
    .up-toast__spinner { animation-duration: 2700ms; }
}
`;
