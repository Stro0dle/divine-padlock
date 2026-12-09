/** Injected by esbuild (`scripts/build.mjs`). */
declare const IS_DEV: boolean;

declare module "*.png" {
    const dataUrl: string;
    export default dataUrl;
}

interface Character {
    /** Public snapshot received from this character. */
    UltimatePadlock?: import("../core/types").ModStorage
}

interface ItemProperties {
    /** Divine Padlock marker; our hooks keep it through bundles. */
    UltimatePadlock?: boolean
}
