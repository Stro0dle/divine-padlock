/** Injected by esbuild (`scripts/build.mjs`). */
declare const IS_DEV: boolean;

declare module "*.png" {
    const dataUrl: string;
    export default dataUrl;
}

interface Character {
    /** Public Divine Lockpadlock data received from this (online) character. */
    UltimatePadlock?: import("../core/types").ModStorage
}

interface ItemProperties {
    /** Marks an item locked by a Divine Lockpadlock (kept through bundles by our ItemProperties hooks). */
    UltimatePadlock?: boolean
}
