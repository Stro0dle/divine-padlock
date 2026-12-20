const WAX_RADII = [49, 46, 50, 47, 49, 45, 48, 50, 46, 49, 47, 50, 45, 48, 49, 46, 50, 47, 48, 45, 49, 47, 50, 46];
const WAX_EDGE = WAX_RADII.map((radius, i) => {
    const angle = (i / WAX_RADII.length) * Math.PI * 2;
    return `${(50 + radius * Math.cos(angle)).toFixed(1)}% ${(50 + radius * Math.sin(angle)).toFixed(1)}%`;
}).join(", ");

const TEAR_STEPS = 28;
const tearDepth = (i: number): number => i === 0 || i === TEAR_STEPS ? 0 : Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.2;
const PAPER_EDGE = ["0 0", ...Array.from({ length: TEAR_STEPS + 1 }, (_, i) => `calc(100% - ${tearDepth(i).toFixed(3)}em) ${((i / TEAR_STEPS) * 100).toFixed(2)}%`), "0 100%"].join(", ");

export const TOAST_CSS = `
.up-toasts {
    position: fixed; z-index: 100001; display: flex; flex-direction: column; align-items: stretch; gap: 0.75em; pointer-events: none;
    font-family: var(--up-display-font); -webkit-font-smoothing: antialiased;
}
.up-toast {
    position: relative; display: flex; align-items: center; min-height: 2.6em; margin-left: 1.5em;
    padding: 0.8em 1.4em 0.85em 2.5em; color: var(--up-ink); line-height: 1.3; cursor: pointer; pointer-events: auto;
    filter: drop-shadow(0 0.08em 0.1em color-mix(in srgb, var(--up-ink) 30%, transparent)) drop-shadow(0 0.5em 0.8em color-mix(in srgb, var(--up-ink) 22%, transparent));
    rotate: var(--up-tilt, -0.5deg); animation: up-note-in 420ms var(--up-ease-out) both;
}
.up-toast:nth-child(even) { --up-tilt: 0.4deg; }
.up-toast::before { content: ""; position: absolute; inset: 0; background: var(--up-paper-raised); clip-path: polygon(${PAPER_EDGE}); }
.up-toast--info { --up-seal: var(--up-slate); }
.up-toast--success { --up-seal: var(--up-verdigris); }
.up-toast--warning { --up-seal: var(--up-ochre); }
.up-toast--error { --up-seal: var(--up-rubric); }
.up-toast__seal, .up-toast__spinner { position: absolute; z-index: 1; left: -1.45em; top: 50%; width: 3em; height: 3em; margin-top: -1.5em; }
.up-toast__seal {
    display: flex; align-items: center; justify-content: center; rotate: -10deg;
    color: color-mix(in srgb, var(--up-seal) 55%, #000); filter: drop-shadow(0 0.08em 0.1em color-mix(in srgb, var(--up-ink) 45%, transparent));
    animation: up-seal-stamp 360ms 160ms var(--up-ease-out) both;
}
.up-toast__seal::before { content: ""; position: absolute; inset: 0; background: var(--up-seal); clip-path: polygon(${WAX_EDGE}); }
.up-toast__seal::after {
    content: ""; position: absolute; inset: 21%; border-radius: 50%;
    border: 0.09em solid color-mix(in srgb, var(--up-seal) 60%, #000); box-shadow: 0 0.06em 0 color-mix(in srgb, var(--up-seal) 70%, #fff);
}
.up-toast__seal svg { position: relative; width: 1.05em; height: 1.05em; filter: drop-shadow(0 0.05em 0 color-mix(in srgb, var(--up-seal) 70%, #fff)); }
.up-toast__spinner {
    border-radius: 50%; background: var(--up-paper-raised); border: 0.28em solid color-mix(in srgb, var(--up-gold-leaf) 40%, var(--up-paper-raised));
    border-top-color: var(--up-gold-deep); animation: up-spin 900ms linear infinite;
}
.up-toast__text { position: relative; min-width: 0; }
.up-toast__title { margin: 0 0 0.1em; letter-spacing: 0.01em; font-size: 1.12em; font-weight: 600; }
.up-toast__message { margin: 0; overflow-wrap: anywhere; font-family: var(--up-ui-font); font-size: 1.02em; }
.up-toast__title + .up-toast__message { font-size: 0.95em; color: color-mix(in srgb, var(--up-ink) 85%, transparent); }
@keyframes up-note-in { from { opacity: 0; transform: translateX(1.5em); } }
@keyframes up-seal-stamp { from { opacity: 0; transform: scale(1.7); } }
@media (prefers-reduced-motion: reduce) {
    .up-toast { animation: up-fade-in 200ms ease-out; }
    .up-toast__seal { animation: none; }
    .up-toast__spinner { animation-duration: 2700ms; }
}
`;
